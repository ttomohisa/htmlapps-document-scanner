"""Package the validated build, checking against the committed snapshot; no network."""
import argparse
import base64
import gzip
import hashlib
import json
import os
import re
from datetime import datetime
from pathlib import Path
from subprocess import check_output
from tempfile import TemporaryDirectory
from zipfile import ZIP_STORED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
REPO = "ttomohisa/htmlapps-document-scanner"
ASSETS = ("index.html", "index.self-extract.html", "build-manifest.json",
          "dependency-manifest.json", "self-extract-manifest.json")
SITE_FILES = ASSETS + (".nojekyll",)


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def json_block(html, name):
    match = re.search(rb'<script\b[^>]*id="' + name + rb'"[^>]*>(.*?)</script>', html, re.S)
    require(match is not None, f"Missing {name.decode()}")
    return json.loads(match[1])


def checked_build(files, config):
    html, wrapper = [files[name] for name in ASSETS[:2]]
    build, deps, digest = [json.loads(files[name]) for name in ASSETS[2:]]
    when = build.get("generatedAtUtc", "")
    require(re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{7}Z", when), "Missing UTC build timestamp")
    require(build == {"name": config["name"], "version": config["version"], "generatedAtUtc": when,
                      "dependencyCount": 0, "runtimeNetworkBlocked": True}, "Wrong build metadata")
    require(deps == {"generatedAtUtc": when, "dependencies": []}, "Unexpected runtime dependencies")
    require(json_block(html, b"appConfig") == config and json_block(html, b"buildManifest") == build,
            "Inline metadata mismatch")
    label = when[:16].replace("T", " ") + " UTC"
    require(f'id="builtAt">{label}</'.encode() in html, "Help build timestamp differs")
    payload = re.search(rb"const b='(H4sI[A-Za-z0-9+/=]+)'", wrapper)
    require(payload is not None, "Missing standalone gzip payload")
    compressed = base64.b64decode(payload[1], validate=True)
    require(gzip.decompress(compressed) == html, "Self-extract does not restore the readable HTML")
    require(digest == {"generatedAtUtc": when, "sourceBytes": len(html), "compressedBytes": len(compressed),
                       "selfExtractBytes": len(wrapper), "sourceSha256": sha(html), "selfExtractSha256": sha(wrapper)},
            "Standalone digest or size differs")
    return when


def normalized(html, when, revision=""):
    # A clean CI checkout embeds its exact SHA. A tracked artifact cannot
    # contain its own commit. Check the revision and both links before comparing.
    project = ("https://github.com/" + REPO).encode()
    source = project + (b"/tree/" + revision.encode() if revision else b"")
    def link(url):
        return b'<a data-bk-source href="' + url + b'" rel="noopener noreferrer" target="_blank">' + url + b'</a>'
    attr = b'data-revision="' + revision.encode() + b'"'
    require(html.count(attr) == 1 and html.count(link(source)) == 1,
            "Application information must identify the expected repository and revision")
    html = html.replace(attr, b'data-revision=""').replace(link(source), link(project))
    label = when[:16].replace("T", " ") + " UTC"
    return html.replace(b"\r\n", b"\n").replace(when.encode(), b"__UTC__").replace(label.encode(), b"__BUILD_LABEL__")


def package(commit, validated, output):
    require(re.fullmatch(r"[a-f0-9]{40}", commit), "Pass an exact Git SHA")
    require(check_output(["git", "rev-parse", "HEAD"], cwd=ROOT).decode().strip() == commit,
            "Checkout does not match release SHA")

    def git_file(name):
        return check_output(["git", "show", f"{commit}:{name}"], cwd=ROOT)

    config = json.loads(git_file("app.config.json"))
    require(config["repository"] == {"owner": "ttomohisa", "name": "htmlapps-document-scanner"},
            "Wrong application repository")
    version = config["version"]
    require(re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}", version), "Invalid release version")
    tag = "v" + version
    snapshot = {name: git_file("dist/" + name) for name in ASSETS}
    fresh = {name: (validated / name).read_bytes() for name in ASSETS}
    stamp, comparison = checked_build(snapshot, config), checked_build(fresh, config)
    require((validated / ".nojekyll").read_bytes() == b"", "Missing or nonempty .nojekyll")
    require(snapshot["index.html"] == git_file("document-scanner.html"),
            "Root distribution HTML is not the release version")
    require(normalized(snapshot["index.html"], stamp) == normalized(fresh["index.html"], comparison, commit),
            "Committed HTML differs from the validated build")
    notes = "docs/releases/" + tag + ".md"
    notes_data = git_file(notes).decode().replace("\r\n", "\n").strip()
    note_heading = f"# Submission PDF Scanner {tag}\n"
    require(notes_data.startswith(note_heading) and notes_data[len(note_heading):].strip(), "Wrong release notes")
    docs = ("README-FIRST.txt", "README.md", "README.ja.md", "CHANGELOG.md", "LICENSE",
            "THIRD_PARTY_NOTICES.md", "SECURITY.md", "APP_SPEC.md", "VERIFY_OFFLINE.md",
            "assets/screenshot.png", "assets/screenshot-en.png", notes)
    entries = {name: git_file(name) for name in docs}
    entries.update({"dist/" + name: content for name, content in fresh.items()})
    entries["RELEASE.json"] = (json.dumps({"repository": REPO, "tag": tag, "commit": commit,
                                          "htmlSha256": sha(fresh["index.html"])}, indent=2) + "\n").encode()
    for doc in ("README.md", "README.ja.md"):
        for dest in re.findall(r"\]\(([^)]+)\)", entries[doc].decode()):
            if not dest.startswith(("https:", "http:", "#")):
                require(dest.partition("#")[0] in entries, f"Missing ZIP link: {dest}")
    require(all(entries.values()), "Empty release entry")
    output.mkdir(exist_ok=True, parents=True)
    prefix = "htmlapps-document-scanner-" + tag
    files = [output / (prefix + suffix) for suffix in (".html", ".self-extract.html", ".zip")]
    checksum = output / "SHA256SUMS.txt"
    require(set(output.iterdir()) <= set(files + [checksum]), "Unexpected files in release output")
    files[0].write_bytes(fresh["index.html"])
    files[1].write_bytes(fresh["index.self-extract.html"])
    # Avoid differences from runner filesystem times or zlib versions on a retry.
    date = datetime.fromisoformat(comparison[:19]).timetuple()[:6]
    with ZipFile(files[2],"w") as archive:
        for name, content in entries.items():
            info = ZipInfo(name, date)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, content, compress_type=ZIP_STORED)
    with ZipFile(files[2]) as archive:
        require(archive.namelist() == list(entries) and archive.testzip() is None and
                all(archive.read(name) == content for name, content in entries.items()), "ZIP failed verification")
    sums = "".join(f"{sha(file.read_bytes())}  {file.name}\n" for file in files).encode()
    checksum.write_bytes(sums)
    print(f"Verified {tag} from {commit}: {len(entries)} ZIP entries; SHA256SUMS.txt {sha(sums)}")
    return sha(sums)


def verify_package(commit, validated, output):
    require(set(path.name for path in validated.iterdir()) == set(SITE_FILES),
            "Expected exactly the verified flat site files")
    require(all(path.is_file() and not path.is_symlink() for path in validated.iterdir()),
            "Unexpected site file type")
    with TemporaryDirectory(prefix="scanner-package-") as directory:
        expected = Path(directory)
        digest = package(commit, validated, expected)
        require(set(path.name for path in output.iterdir()) == set(path.name for path in expected.iterdir()),
                "Unexpected release file names")
        require(all(path.is_file() and not path.is_symlink() and path.read_bytes() == (expected / path.name).read_bytes()
                    for path in output.iterdir()), "Artifact Release files differ from the validated site")
        return digest


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--commit", required=True)
    args.add_argument("--validated", type=Path, default=ROOT / "dist")
    args.add_argument("--output", type=Path, default=ROOT / "dist" / "release")
    args.add_argument("--verify", action="store_true", help="Verify retained site and Release artifact bytes without rewriting them")
    options = vars(args.parse_args())
    run = verify_package if options.pop("verify") else package
    digest = run(**options)
    if os.getenv("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as handle:
            print("digest=" + digest, file=handle)
