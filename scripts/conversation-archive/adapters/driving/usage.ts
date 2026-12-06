export const USAGE = `Usage:
  conversation-archive.ts pack SOURCE [--out FILE] [--conversation UUID|NAME] [--include PATH]...
                               [--title TITLE] [--reconstructed] [--force]
      (--include takes PATH or URL=PATH)
  conversation-archive.ts list SOURCE
  conversation-archive.ts version

pack  Normalize one conversation and the artifacts it produced into a .tar.gz archive holding
      manifest.json, conversation.md, conversation.json, artifacts/, attachments/ and raw/.
      SOURCE is a Claude Code or desktop session transcript (.jsonl), a session export or
      session folder (.zip or folder of .jsonl), a claude.ai data export (.zip, folder, or
      conversations.json), or a conversation pasted as text (.md, .txt).
      --reconstructed marks a .md or .txt source as written by the assistant from its own
      context, for environments with no transcript file (chat, some remote sessions).
      --include adds files the source does not contain (published artifacts, an outputs folder);
      it may be repeated. --include URL=PATH also records that PATH holds the content published
      at URL, so the report stops listing that link as missing. --out defaults to ./<date>-<title-slug>.tar.gz.
list  List the conversations of a claude.ai data export, most recent first.
version  Print the plugin version.

Exit codes: 0 ok, 1 unreadable or ambiguous source, 2 usage error.
`;
