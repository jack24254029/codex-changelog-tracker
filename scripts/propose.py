"""Open or fast-forward a bot-owned data PR. This script never reviews or merges PRs."""

import json
import os
import re
import shutil
import subprocess
from pathlib import Path

if __package__:
    from .sync import decode_archive, read_archive, write_archive
else:
    from sync import decode_archive, read_archive, write_archive

REPOSITORY = "jack24254029/codex-changelog-tracker"
AUTHOR = "41898282+github-actions[bot]@users.noreply.github.com"
PROPOSAL = Path(".cache/proposal")
PREFIX = "automation/changelog-"


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def automation_pr(pulls):
    matches = [p for p in pulls if not p["isCrossRepository"] and p["headRefName"].startswith(PREFIX)]
    if len(matches) > 1:
        raise RuntimeError("找到多個資料 PR，請先人工審查")
    if not matches:
        return None
    pr = matches[0]
    if (pr["author"]["login"] not in ("app/github-actions", "github-actions[bot]")
            or not re.fullmatch(PREFIX + r"\d+", pr["headRefName"])):
        raise RuntimeError("分支並非由本站排程建立，停止寫入")
    return pr


def propose():
    if (os.environ.get("GITHUB_REPOSITORY") != REPOSITORY
            or os.environ.get("GITHUB_REF") != "refs/heads/main"
            or os.environ.get("GITHUB_EVENT_NAME") not in ("schedule", "workflow_dispatch")):
        raise RuntimeError("僅允許在本站 main 的排程或手動工作流程執行")
    head = run("git", "rev-parse", "HEAD")
    if head != run("git", "ls-remote", "origin", "refs/heads/main").split()[0]:
        raise RuntimeError("main 已更新，請從新版重新執行")
    archive = read_archive(PROPOSAL / "updates.js")
    candidate = archive["items"]
    if candidate == read_archive(Path("assets/updates.js"))["items"]:
        print("內容未變更，不建立 PR")
        return
    pr = automation_pr(json.loads(run("gh", "pr", "list", "--state", "open", "--base", "main",
                                    "--limit", "100", "--json", "headRefName,headRefOid,author,isCrossRepository")))
    if pr:
        branch = pr["headRefName"]
        run("git", "fetch", "origin", "refs/heads/" + branch)
        previous = run("git", "rev-parse", "FETCH_HEAD")
        if previous != pr["headRefOid"]:
            raise RuntimeError("資料分支剛有新提交，停止更新")
        existing = decode_archive(run("git", "show", previous + ":assets/updates.js"))["items"]
        # Keep the first observation time across daily runs of an open proposal.
        prior = {x["id"]: x for x in existing}
        restored = False
        for row in candidate:
            old = prior.get(row["id"], {})
            if (row.get("revisions") and old.get("revisions")
                    and old.get("sources") == row.get("sources")
                    and row["revisions"][-1]["changes"] == old["revisions"][-1]["changes"]):
                restored = True
                row["revisions"][-1]["detected"] = old["revisions"][-1]["detected"]
        if existing == candidate:
            print("相同更新已在審核中")
            return
        authors = run("git", "log", "--format=%ae", head + ".." + previous).splitlines()
        if not authors or set(authors) != {AUTHOR} or not {x["id"] for x in existing} <= {x["id"] for x in candidate}:
            print("保留既有 PR 的人工修改或歷史資料，待審核後再提出更新")
            return
        if subprocess.run(["git", "merge-base", "--is-ancestor", head, previous]).returncode:
            print("main 已前進，保留既有 PR 待人工處理")
            return
        if restored:
            write_archive(PROPOSAL / "updates.js", candidate, archive["synced"])
        run("git", "switch", "-c", branch, previous)
    else:
        branch = PREFIX + str(int(os.environ["GITHUB_RUN_ID"]))
        run("git", "switch", "-c", branch)
    for name, target in [("updates.js", "assets/updates.js"), ("feed.xml", "feed.xml")]:
        shutil.copyfile(PROPOSAL / name, target)
    run("git", "add", "--", "assets/updates.js", "feed.xml")
    run("git", "-c", "user.name=github-actions[bot]", "-c", "user.email=" + AUTHOR, "commit",
        "-m", "chore(data): 同步官方更新日誌", "-m", "整理公開的 Codex 與 ChatGPT 變更，供人工複核。")
    run("git", "push", "origin", "HEAD:refs/heads/" + branch)
    if not pr:
        print(run("gh", "pr", "create", "--base", "main", "--head", branch,
                  "--title", "同步 Codex 與 ChatGPT 官方更新",
                  "--body", "請先核對分類與摘要。如 GitHub 顯示 Approve workflows to run，請先允許 CI 執行。"
                  "等待驗證完成後再由維護者合併，合併前不會公開新文章。"))


if __name__ == "__main__":
    propose()
