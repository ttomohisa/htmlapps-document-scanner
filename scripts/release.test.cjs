const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync, writeFileSync, mkdtempSync, rmSync} = require('node:fs');
const {createHash} = require('node:crypto');
const {join} = require('node:path');
const {tmpdir} = require('node:os');

const {version} = require('../app.config.json');
const tag = 'v' + version, sha = 'a'.repeat(40), before = 'b'.repeat(40);
const repo = {owner:'ttomohisa', repo:'htmlapps-document-scanner'};
const context = {repo, eventName:'push', ref:'refs/heads/main', sha, payload:{before}};
const hash = data => createHash('sha256').update(data).digest('hex');
const read = file => readFileSync(join(__dirname, '..', file), 'utf8');
const release = () => require('../.github/scripts/release.cjs');

test('one immutable build is deployed and published; PRs and manual runs cannot publish', () => {
  const yml = read('.github/workflows/deploy-pages.yml');
  assert.match(yml, /push:\s+branches: \[main\]/);
  assert.match(yml, /github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(yml, /pull_request|secrets\./);
  assert.equal(yml.match(/contents: write/g)?.length, 1);
  assert.ok(yml.indexOf('contents: write') > yml.indexOf('\n  publish:'));
  assert.equal(yml.match(/artifact-ids: \$\{\{ needs\.prepare\.outputs\.artifact/g)?.length,2);
  assert.match(yml, /steps\.retained\.outputs\.id \|\| steps\.upload\.outputs\.artifact-id/);
  assert.match(yml, /PUBLICATION_ARTIFACT: document-scanner-publication-\$\{\{ github.run_id \}\}/);
  assert.match(yml, /PAGES_ARTIFACT: github-pages-\$\{\{ github.run_attempt \}\}/);
  assert.match(yml, /path: publication\/site/);
  assert.match(yml, /artifact_name: \$\{\{ env\.PAGES_ARTIFACT/);
  assert.match(yml, /needs\.prepare\.outputs\.digest/);
  assert.match(yml, /--commit/);
  assert.match(yml, /needs\.prepare\.outputs\.tag != ''/);
  assert.match(yml, /needs\.deploy\.result == 'success'/);
  assert.match(yml, /preflight\(/);
  assert.equal(yml.match(/node scripts\/verify-pages\.cjs/g)?.length,2);
  assert.match(yml, /include-hidden-files: true/);
  const pr = read('.github/workflows/build-standalone.yml');
  assert.doesNotMatch(pr, /contents: write|secrets\.|pull_request_target/);
  for (const workflow of [pr, yml]) {
    assert.match(workflow, /node --test scripts\/release\.test\.cjs/);
    assert.match(workflow, /node scripts\/release-intent\.cjs/);
    assert.match(workflow, /python scripts\/package-release\.py/);
    assert.match(workflow, /persist-credentials: false/);
    assert.match(workflow, /fetch-depth: 0/);
  }
});

test('check the config at the pre-push SHA and require a stable numeric increase', async () => {
  const {prepare, isBump} = release();
  assert.ok(isBump('1.0.5','1.1.0'));
  assert.ok(isBump('1.9.9','1.10.0'));
  assert.equal(isBump(version,version),false);
  for (const next of ['1.0.4','1.02.3','1.0.6-alpha','1.2.3/..','1.2.3\n',null])
    assert.throws(() => isBump('1.0.5',next));
  const run = previous => prepare({context, github:{rest:{repos:{getContent: async args => {
    assert.deepEqual(args, {...repo, ref:before, path:'app.config.json'});
    const content = Buffer.from(JSON.stringify({version:previous})).toString('base64');
    return {data:{content}};
  }}}}});
  assert.equal(await run('0.0.0'),tag);
  assert.equal(await run(version),'');
  await assert.rejects(() => run('9999.0.0'));
});

// Only this in-memory client receives calls. No GitHub token or live release is used.
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'scanner-release-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const names = ['.html','.self-extract.html','.zip'].map(s => repo.repo + '-' + tag + s);
  const sums = names.map(name => {
    writeFileSync(join(dir,name), name);
    return hash(name) + '  ' + name + '\n';
  }).join('');
  writeFileSync(join(dir,'SHA256SUMS.txt'),sums);
  const writes = [], state = {main:sha, writes, dir};
  const github = {
    paginate: async () => state.item ? [state.item] : [],
    rest: {
      git: {
        getRef: async ({ref}) => {
          const object = ref === 'heads/main' ? {type:'commit',sha:state.main} : state.tag;
          if (state.error || !object) throw Object.assign(Error('ref error'),{status:state.error || 404});
          return {data:{ref:'refs/'+ref,object}};
        },
        getTag: async () => ({data:{object:{type:'commit',sha}}}),
        createRef: async args => {
          assert.deepEqual(args,{...repo,ref:'refs/tags/'+tag,sha});
          writes.push('tag');
          state.tag = {type:'commit',sha};
        }
      },
      repos: {
        listReleases: () => {},
        createRelease: async args => {
          assert.equal(args.tag_name,tag);
          assert.equal(args.target_commitish,sha);
          assert.equal(args.draft,true);
          assert.ok(!state.item);
          writes.push('draft');
          state.item = {...args,id:123,assets:[],prerelease:false};
          return {data:state.item};
        },
        getRelease: async () => ({data:state.item}),
        uploadReleaseAsset: async ({release_id,name,data}) => {
          assert.equal(release_id,123);
          assert.ok(state.item.draft);
          assert.ok(!state.item.assets.some(a => a.name === name));
          if (state.failAt === state.item.assets.length) throw Error('interrupted');
          writes.push(name);
          const asset = {name,state:'uploaded',size:data.length,digest:'sha256:'+hash(data)};
          if (state.corrupt) asset.digest = 'sha256:'+hash('wrong');
          state.item.assets.push(asset);
          return {data:asset};
        },
        updateRelease: async args => {
          assert.equal(args.release_id,123);
          assert.equal(args.draft,false);
          assert.equal(state.item.assets.length,4);
          assert.ok(state.item.draft);
          writes.push('publish');
          state.item.draft = false;
          return {data:state.item};
        }
      }
    }
  };
  state.github=github;state.digest=hash(sums);
  state.run = (changes={}) => release().publish({github,context,dir,digest:hash(sums),...changes});
  return state;
}

test('resume a matching draft, publish four verified files and never rewrite a published release', async t => {
  const mock = fixture(t);
  mock.failAt = 2;
  await assert.rejects(mock.run(),/interrupted/);
  assert.equal(mock.item.draft,true);
  mock.failAt = null;
  await mock.run();
  assert.equal(mock.item.draft,false);
  assert.equal(mock.writes.length,7);
  await mock.run();
  mock.item.assets.pop();
  await assert.rejects(mock.run());
  assert.equal(mock.writes.length,7);
});

test('wrong event, fork, stale main, tag conflict, denied API and foreign draft fail closed', async t => {
  const mock = fixture(t);
  for (const changes of [{ref:'refs/heads/not-main'}, {eventName:'pull_request'},
                         {repo:{...repo,owner:'fork'}}, {sha:'not-a-sha'}])
    await assert.rejects(mock.run({context:{...context,...changes}}));
  for (const state of [{main:before}, {error:403}, {tag:{type:'commit',sha:before}},
                       {item:{tag_name:tag,draft:true,id:123,name:'Foreign'}}]) {
    const isolated = Object.assign(fixture(t),state);
    await assert.rejects(isolated.run());
    assert.deepEqual(isolated.writes,[]);
  }
  assert.deepEqual(mock.writes,[]);
});

test('check the exact artifact and uploaded digests before publishing', async t => {
  const mock = fixture(t);
  await assert.rejects(mock.run({digest:hash('wrong')}));
  writeFileSync(join(mock.dir,repo.repo + '-' + tag + '.html'),'tamper');
  await assert.rejects(mock.run());
  assert.deepEqual(mock.writes,[]);
  const remote = fixture(t);
  remote.tag = {type:'tag',sha:before};
  remote.corrupt = true;
  await assert.rejects(remote.run());
  assert.equal(remote.item.draft,true);
  assert.ok(!remote.writes.includes('tag') && !remote.writes.includes('publish'));
});

test('peel an annotated tag, reject stale or cyclic tag chains without writes',async t=>{
  const {publish}=release();
  for(const [which,target] of [['stale',before],['cycle','c'.repeat(40)]]){
    const mock=fixture(t);
    mock.tag={type:'tag',sha:'c'.repeat(40)};
    const gh=mock.github;
    gh.rest.git.getTag=async()=>({data:{object:{type:which==='cycle'?'tag':'commit',sha:target}}});
    await assert.rejects(mock.run(),which==='stale'?/Refusing to move/:/tag chain/);
    assert.deepEqual(mock.writes,[]);
  }
  const correct=fixture(t);
  correct.tag={type:'tag',sha:'c'.repeat(40)};
  await publish({github:correct.github,context,dir:correct.dir,digest:correct.digest});
  assert.equal(correct.item.draft,false);
  assert.ok(!correct.writes.includes('tag'));
});

test('if main advances during uploads, the draft is not published',async t=>{
  const mock=fixture(t);
  const upload=mock.github.rest.repos.uploadReleaseAsset;
  mock.github.rest.repos.uploadReleaseAsset=async args=>{
    const result=await upload(args);mock.main=before;return result;
  };
  await assert.rejects(mock.run(),/main advanced/);
  assert.equal(mock.item.draft,true);
  assert.ok(!mock.writes.includes('publish'));
});

test('require increasing version for build input changes, not docs-only changes', () => {
  const {shouldPublish, buildInputs} = require('./release-intent.cjs');
  assert.equal(shouldPublish(version,version,false),false);
  assert.equal(shouldPublish('1.1.2',version,true),true);
  assert.throws(()=>shouldPublish(version,version,true),/increase app.config.json version/);
  assert.throws(()=>shouldPublish('99.0.0',version,true),/downgrade/);
  for(const file of ['src','dist','document-scanner.html','app.config.json','scripts/expand-app-info.ps1'])
    assert.ok(buildInputs.includes(file));
  assert.ok(!buildInputs.includes('docs'));
});

test('read-only preflight prevents changed Pages bytes if a release or tag conflicts', async t => {
  const mock = fixture(t);
  const options = {github:mock.github,context,dir:mock.dir,digest:mock.digest};
  await release().preflight(options);
  assert.deepEqual(mock.writes,[]);
  mock.tag = {type:'commit',sha};
  // A read-only client may not see an interrupted draft. Reuse the original
  // workflow artifact before deploying; never regenerate after an existing tag.
  await assert.rejects(release().preflight(options),/artifact was not retained/);
  await release().preflight({...options,allowExistingTag:true});
  await mock.run();
  const writes = mock.writes.slice();
  await release().preflight(options);
  mock.item.assets[0].digest = 'sha256:' + hash('wrong');
  await assert.rejects(release().preflight(options),/Digest mismatch/);
  assert.deepEqual(mock.writes,writes);
});

test('only a unique, retained immutable artifact for this run can be reused', async () => {
  const contextForRun={...context,runId:123};
  const name='document-scanner-publication-123';
  const query=items=>release().retainedArtifact({
    context:contextForRun,name,github:{
      rest:{actions:{listWorkflowRunArtifacts:()=>{}}},
      paginate:async(_,args)=> {
        assert.deepEqual(args,{...repo,run_id:123,per_page:100});
        return items;
      }
    }
  });
  assert.equal(await query([{name,id:7,expired:false},{name:'unrelated',id:5}]),'7');
  assert.equal(await query([{name,id:6,expired:true}]),'');
  await assert.rejects(query([{name,id:6},{name,id:7}]),/Ambiguous/);
});

test('only explicit disabled Pages may skip; unknown settings and failures do not',async()=>{
  const {pagesReady}=require('./check-pages.cjs');
  const response=(status,body,headers={})=>new Response(JSON.stringify(body),{status,headers});
  const run=responses=>{
    let cursor=0;
    return pagesReady({api:'https://api.github.com',repository:repo.owner+'/'+repo.repo,token:'fixture',
      request:async()=> {
        assert.ok(cursor<responses.length);
        const r=responses[cursor++];
        if(r instanceof Error)throw r;
        return r;
      },wait:async()=>{}});
  };
  assert.equal(await run([response(200,{html_url:'https://example.test/'})]),true);
  assert.equal(await run([response(404,{}),response(200,{has_pages:false})]),false);
  await assert.rejects(run([response(404,{}),response(200,{has_pages:true})]),/did not confirm/);
  await assert.rejects(run([response(403,{})]),/403/);
  await assert.rejects(run([response(500,{}),response(503,{}),response(502,{})]),/502/);
  await assert.rejects(run([new Error('offline'),new Error('offline'),new Error('offline')]),/3 attempts/);
  assert.equal(await run([response(503,{}),response(200,{html_url:'https://example.test/'})]),true);
  await assert.rejects(run([response(200,{})]),/malformed/);
});

test('both live Pages variants must equal the same retained artifact',async t=>{
  const {verifyPages}=require('./verify-pages.cjs');
  const mock=fixture(t);
  writeFileSync(join(mock.dir,'index.html'),'normal');
  writeFileSync(join(mock.dir,'index.self-extract.html'),'compact');
  const run=(name)=>verifyPages(mock.dir,{wait:async()=>{},request:async url=>
    new Response(url.endsWith('index.html')?'normal':name)});
  await run('compact');
  await assert.rejects(run('different'),/Unable to confirm live Pages bytes/);
});
