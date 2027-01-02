'use strict';
// Runs from the exact main checkout. Only the publish job receives contents:write.
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {readFileSync, readdirSync} = require('node:fs');
const {join} = require('node:path');
const {version} = require('../../app.config.json');
const tag = 'v' + version;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function parts(value) {
  assert.match(value, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/, 'Expected MAJOR.MINOR.PATCH');
  return value.split('.').map(BigInt);
}

function isBump(previous, next) {
  const from = parts(previous), to = parts(next);
  const i = to.findIndex((v, index) => v !== from[index]);
  if (i < 0) return false;
  assert.ok(to[i] > from[i], 'Refusing to release a version downgrade');
  return true;
}

function checkTarget(context) {
  assert.equal(context.repo.owner, 'ttomohisa');
  assert.equal(context.repo.repo, 'htmlapps-document-scanner');
  assert.equal(context.eventName, 'push');
  assert.equal(context.ref, 'refs/heads/main');
  assert.ok(!context.payload.deleted, 'Refusing a deleted branch');
  assert.match(context.sha, /^[a-f0-9]{40}$/);
  parts(version);
}

async function prepare({github, context}) {
  checkTarget(context);
  const ref = context.payload.before;
  assert.match(ref, /^(?!0{40})[a-f0-9]{40}$/, 'Missing previous main SHA');
  const {data} = await github.rest.repos.getContent({...context.repo, ref, path:'app.config.json'});
  const previous = JSON.parse(Buffer.from(data.content,'base64').toString('utf8')).version;
  if(!isBump(previous, version))return '';
  releaseNotes();
  return tag;
}

// Only data crosses the job boundary. Bind the exact three downloads to the
// checksum file and independently bind that file to the read-only job output.
function verifiedFiles(dir, digest) {
  const names = ['.html','.self-extract.html','.zip'].map(s => 'htmlapps-document-scanner-' + tag + s);
  const files = new Map();
  for (const entry of readdirSync(dir,{withFileTypes:true})) {
    assert.ok(entry.isFile() && (names.includes(entry.name) || entry.name === 'SHA256SUMS.txt'),
      'Unexpected release entry: ' + entry.name);
    const bytes = readFileSync(join(dir,entry.name));
    assert.ok(bytes.length, 'Empty release file');
    files.set(entry.name,bytes);
  }
  assert.equal(files.size,names.length + 1,'Missing release files');
  const sums = files.get('SHA256SUMS.txt');
  assert.equal(hash(sums),digest,'Unexpected checksum file');
  assert.equal(sums.toString(),names.map(name => hash(files.get(name)) + '  ' + name + '\n').join(''));
  return files;
}

function releaseNotes() {
  const notes=readFileSync(join(__dirname,'../../docs/releases/',tag+'.md'),'utf8').replaceAll('\r\n','\n').trim();
  const heading='# Submission PDF Scanner '+tag+'\n';
  assert.ok(notes.startsWith(heading)&&notes.slice(heading.length).trim(), 'Missing or mismatched release notes');
  return notes;
}

async function publication({github, context, dir = 'release-files', digest, readOnly = false, allowExistingTag = false}) {
  checkTarget(context);
  const files = verifiedFiles(dir,digest);
  const {repo, sha} = context;
  const {git, repos} = github.rest;
  const name = 'Submission PDF Scanner ' + tag;
  const notes = releaseNotes();
  const body = notes + '\n\n[Source commit](https://github.com/' + repo.owner + '/' + repo.repo + '/commit/' + sha + ')';

  async function checkMain() {
    const {data} = await git.getRef({...repo,ref:'heads/main'});
    assert.equal(data.object.sha,sha,'main advanced during the build');
  }
  async function checkTag(optional = false) {
    let result;
    try { result = await git.getRef({...repo,ref:'tags/' + tag}); }
    catch (error) {
      if (optional && error.status === 404) return false;
      throw error;
    }
    assert.equal(result.data.ref,'refs/tags/' + tag);
    let object = result.data.object;
    const seen = new Set();
    while (object.type === 'tag') {
      assert.match(object.sha, /^[0-9a-f]{40}$/);
      assert.ok(seen.size < 8 && !seen.has(object.sha), 'Unresolvable annotated tag chain');
      seen.add(object.sha);
      object = (await git.getTag({...repo,tag_sha:object.sha})).data.object;
    }
    assert.equal(object.type,'commit');
    assert.equal(object.sha,sha,'Refusing to move an existing tag');
    return true;
  }

  // The by-tag endpoint omits drafts. A retry must reuse its original draft,
  // never replace an existing upload or touch a release from another commit.
  const releases = await github.paginate(repos.listReleases,{...repo,per_page:100});
  const matches = releases.filter(r => r.tag_name === tag);
  assert.ok(matches.length <= 1,'Ambiguous release identity');
  let item = matches[0];
  function remaining(current, expectedId) {
    assert.equal(current.id,expectedId);
    assert.equal(current.tag_name,tag);
    assert.equal(current.name,name);
    assert.equal(current.body.replaceAll('\r\n','\n').trim(),body,'Unexpected release notes or commit');
    assert.equal(current.prerelease,false);
    assert.equal(typeof current.draft,'boolean');
    const missing = new Map(files);
    for (const asset of current.assets) {
      const bytes = missing.get(asset.name);
      assert.ok(bytes,'Unexpected or duplicate asset: ' + asset.name);
      assert.equal(asset.state,'uploaded');
      assert.equal(asset.size,bytes.length);
      assert.equal(asset.digest,'sha256:' + hash(bytes),'Digest mismatch: ' + asset.name);
      missing.delete(asset.name);
    }
    if (!current.draft) assert.equal(missing.size,0,'Published release is incomplete; refusing changes');
    return missing;
  }
  // Verify conflicts using read-only credentials before deploying the same
  // distribution. A stale or mismatched draft must not permit changed Pages.
  const tagExists = await checkTag(true);
  if (!tagExists) assert.ok(!item,'Existing release is missing its original tag');
  if (item) remaining(item,item.id);
  if (readOnly && tagExists && !item) assert.ok(allowExistingTag,
    "Tag exists but the original publication artifact was not retained; refusing to deploy new bytes");
  await checkMain();
  if (readOnly) return;

  if (!tagExists) {
    assert.ok(!item,'Existing release is missing its original tag');
    await checkMain();
    await git.createRef({...repo,ref:'refs/tags/' + tag,sha});
    await checkTag();
  }
  if (!item) {
    await checkMain();
    item = (await repos.createRelease({...repo,tag_name:tag,target_commitish:sha,
      name,body,draft:true,prerelease:false,make_latest:'false'})).data;
  }
  const params = {...repo,release_id:item.id};
  const missing = remaining(item,params.release_id);
  if (item.draft) {
    await checkMain();
    for (const [name,data] of missing) {
      await checkMain();
      await repos.uploadReleaseAsset({...params,name,data,headers:{'content-type':'application/octet-stream'}});
    }
    item = (await repos.getRelease(params)).data;
    assert.equal(remaining(item,params.release_id).size,0,'Missing upload');
    assert.equal(item.draft,true,'Draft changed during upload');
    await checkTag();
    await checkMain();
    await repos.updateRelease({...params,draft:false,make_latest:'true'});
  }
  await checkTag();
  const published = (await repos.getRelease(params)).data;
  assert.equal(published.draft,false);
  remaining(published,params.release_id);
}

async function preflight(options) { return publication({...options, readOnly:true}); }
async function publish(options) { return publication(options); }

async function retainedArtifact({github, context, name}) {
  checkTarget(context);
  const items = await github.paginate(github.rest.actions.listWorkflowRunArtifacts,
    {...context.repo, run_id: context.runId, per_page:100});
  const matches = items.filter(item => item.name === name && !item.expired);
  assert.ok(matches.length <= 1, 'Ambiguous publication artifact');
  if (!matches.length) return '';
  assert.ok(Number.isSafeInteger(matches[0].id) && matches[0].id > 0, 'Invalid publication artifact ID');
  return String(matches[0].id);
}

module.exports = {prepare, publish, preflight, retainedArtifact, isBump};
