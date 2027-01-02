# Changelog

All notable changes to Drawhaus are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) from the next release on, and versions follow [Semantic Versioning](https://semver.org/); see [RELEASING.md](RELEASING.md).

---

## [Unreleased]

### Added

- **An agent knows how to draw well with only an API key.** The MCP server has a `guide` tool with what used to be in the skill: when to draw, which form to use and examples to draw and to edit. When `draw` gets more than 12 nodes, its answer suggests how to split the board. The skill is still optional, and now follows the same guide.
- **Settings → API Keys explains how to work with an agent.** It has the commands for Claude Code, Codex and other agents, a first prompt to copy, and how to ask for changes. The command for Claude Code now connects all your projects.
- **An agent can leave sticky notes on a board.** Over MCP and in `POST /v1/draw`, `notes` are tied with a dashed line to the shape that each one is about. `view` says which one, and `edit` removes a note with its shape.
- **An agent can draw a map of code.** Over MCP and in `POST /v1/draw`, a box takes a `detail`, a smaller text for a function or a file, or a block of `code` that keeps its spaces and lines. `edit` changes them and `view` reads them. The skill and the MCP server say when to use a map of code, and when a table is better.
- **Each folder has its own mark.** A square with up to three letters or an icon, in one of 16 colors. Without choosing anything, the letters come from the name. The pencil next to a folder changes its mark, and also its name, which the app could not do before.
- **A panel outside Drawhaus can show your folders.** `GET /v1/workspace` gives each folder with its mark, how many boards it has, how many changed in the last 7 days, the last one that changed, and the comments that wait for you or for an agent. `GET /v1/diagrams` says it for each board.
- **An agent sees the folders of the workspace before it works.** `find` over MCP starts with them and what waits in each one. It can also look only at the boards that are in no folder.
- **An agent can put a board that exists in a folder,** or take it out, with `folder` in `edit` over MCP and `folderId` in `PATCH /v1/diagrams/:id`. Only the owner of a board can move it.
- **A panel can search your boards.** `GET /v1/diagrams` takes `q`, for a part of the title or of a text on the board, together with a folder or not.
- **Agents and panels see the tags of each board.** `GET /v1/diagrams` and `find` over MCP give them, and take `tag` to show only the boards that have it.
- **API keys can be read-only.** Choose it when you create the key, for a panel or a script that only shows your boards.
- **Sharing is the same in the dashboard and in the editor.** Both open the same window, where you see your links, copy them and delete them. Choosing who can edit creates nothing: the button says if it creates a link or copies the one you have, and the window says when it expires. In the editor, one click used to create a link that never expired.
- **You can start a diagram from Recent,** also when it is empty. The window of a new diagram says in which workspace and folder it will be saved, and lets you choose another workspace.
- **Recent, Starred and the search say which folder each board is from,** in all your workspaces.

### Fixed

- **A search never shows the boards of the one before.** While the results load, the dashboard says so instead of leaving the old boards under the new search. The search field empties when you go to another view, and a search without results has a button to clear it.
- **Recent puts first what you drew on last.** Drawing on a board did not change its date, only a rename or a change through the API did, so it could stay down in the list.
- **A longer text from an agent makes its box larger.** `edit` over MCP made the letters smaller even with free room around the box, and they stayed small after a shorter text. Now they get smaller only when the box cannot grow, and a shorter text gets its size back.
- **"Hard to read" tells an agent about letters that are too small,** and no longer about arrows that pass the title of the group that they enter, which it could not fix.
- **The version history says who saved each version, and when.** What Drawhaus keeps before an agent changes a board was called "Manual", as if a person had saved it. Now it says "Before an agent's change", the versions that a person saved have their own list, and each one shows its date and time instead of "1d ago".
- **A version that you save is never deleted on its own.** One without a name could disappear after 3 days, when there were many newer ones.
- **"Hard to read" tells an agent when the text of an arrow is over a box, another arrow or its text.** Before, it only showed in the picture of the board.
- **What an agent adds goes where its arrows cross nothing, when there is such a place.** `edit` over MCP only looked at the first arrow of a new box, so another one could go through a box that the agent cannot move. The line of a sticky note also keeps away from other arrows.
- **Settings has a link back to your diagrams.** Only the logo led there, and nothing said so.
- **A screen reader says the name of each board in the list view,** and of the buttons that close a dialog. In the list, a click on the title opens the board; the pencil renames it.
- **Leaving a board takes you back to where you opened it.** The editor has a button that returns to the search, the workspace or the list that you came from, and the logo still goes to Recent. The Back button and a reload of the dashboard also keep the view, and not only Recent. Ending a search goes back to the view where it started.
- **An embed copied from the editor does not expire.** It could use a share link with an end date, and then the board disappeared from the page where you pasted it. An embed that you already pasted keeps the link it has.

---

## [0.15.1] - 2026-12-29

Boards keep your work when the connection fails, and more than 50 bugs are fixed.

**Before you deploy it on an existing server:** make a database backup. The upgrade moves some boards and folders to another workspace or owner, and ends some share links and invitations. Going back to the previous version does not undo it. Reload the boards that are open during the deploy.

### Added

- **Agents keep the diagrams of a project in its folder.** `draw` over MCP and `POST /v1/draw` take the name of a `folder` for a new diagram. If it does not exist, nothing is created and the answer lists the ones that do. `find` names the folder of each diagram, and can look in only one.

### Fixed

- **Restoring a backup made before an upgrade works.** The restore replaces the whole database and then applies the missing migrations. Before, it could say that it worked and change nothing. A damaged, incomplete or newer backup is refused before anything is touched, and any failure says if the data changed. The deploy guide has the steps.
- **A backup without `pg_dump` installed no longer stops the server.** It fails with a message that says what to install, and an unfinished backup is never listed.
- **A new install starts with the steps of the guide.** `docker compose up` failed to build, and without Docker the apps did not find the packages of the repository or the database. In development, everything is now at `http://localhost:5173`, also `/mcp` for agents. PostgreSQL and Redis from Compose are only reachable from your own machine. CI now starts a clean copy both ways and draws a diagram over MCP.
- **Templates saved from a card are only yours.** They go to your templates, and not to the workspace that was open. To share one, use the panel inside the board.
- **No board is left without a workspace.** Drive imports, templates and copies of a version go to a workspace, and so do new folders. Older boards and folders that were in none move to the personal workspace of their owner, where its API keys can also open them. When a workspace or the account of its owner is deleted, what other people had in it goes to their personal workspace. `POST /api/diagrams` with only a `folderId` now needs that folder to be in the personal workspace. A board created without a workspace can no longer be transferred with `POST /api/diagrams/transfer-ownership`, which asks for the new owner to be in its workspace.
- **"Use" in My Templates creates the board in the workspace that is open,** and not always in the personal one.
- **The dashboard shows the right boards.** A slow or failed load no longer leaves the boards of another workspace on screen. Recent, Starred and search offer to move a board to the folders of its own workspace, and a failed move says so.
- **Leaving a workspace takes it off the dashboard**, and "New Workspace" is always there. At the limit of the server, a message says so.
- **Webhooks report every new board.** `diagram.created` is also sent for templates, duplicates and Drive imports.
- **Integration keys saved in the admin panel work.** Google and GitHub sign-in and Google Drive use them right away, without a restart. Before, only the environment variables counted.
- **Google Drive exports again, and stays connected.** The export of a board was refused before it reached Drive. Signing in with Google no longer disconnects Drive, and "Disconnect" now forgets its token. A lost connection asks to connect again, instead of failing or sending you to the sign-in page, and connecting without allowing access no longer says "connected". After connecting another Google account, or when the backup folder was deleted in Drive, the backup finds or creates its folder again.
- **Changes to integration keys are in the audit log**, with the name of the key and never its value.
- **An instance always keeps an admin.** The only active admin cannot delete their account while other users exist, and the page says why.
- **The setup always finishes.** The first account completes it with email, Google or GitHub, the wizard no longer gets stuck on its last steps, and a seeded database starts ready to use.
- **A star is only yours.** It was shared, so anyone who could open a diagram could take it off for everybody. The stars that existed now belong to the owner of each diagram.
- **Maintenance mode stops everything,** not only the pages that load after it. The API, `/v1` and MCP answer 503 and say when to try again. Open boards say that nothing is saved until it ends, and keep the changes while the page stays open. Admins can still sign in and turn it off.
- **Restoring a version no longer uses up your named versions.** The backup made before each restore counted toward the limit of 20. It is now an automatic version, shown as "Before a restore".
- **An API key lasts to the end of the day that you choose.** West of UTC it expired, and was shown, a day early, and choosing today made a key that had already expired.
- **A paused webhook stops at once.** Its pending retries were still sent. They now show as failed, with the reason.
- **Any emoji fits as the icon of a workspace,** and invitation emails show `&` and quotes correctly in the subject.
- **Public API and MCP.** `POST /v1/diagrams` keeps an `appState` sent without elements, the log of requests saves which endpoint was called, and `find` says when a workspace has no diagrams yet.
- **A board without a connection no longer erases what others saved.** Its changes are merged with theirs. It reconnects by itself, however long the cut, and at once when the network is back or you return to the tab.
- **Unsaved work survives.** Going Back right after drawing keeps the drawing, and closing the tab with unsaved changes asks first. After a reload or a lost network, the board offers to recover them, save them as a version or discard them. The same happens when a diagram is replaced while you have unsaved changes.
- **Logging out leaves no unsaved work of yours in the browser.** It asks first if something could not be saved.
- **Comments are not lost when the connection fails.** You are told when one could not be sent, and new ones load after a reconnect.
- **The board says the truth about saving.** "Saved" no longer shows while newer changes wait, the connection badge uses plain words, and an image added without a connection keeps trying to upload instead of being reported as too large.
- **Following somebody ends exactly where they stop.**
- **Boards work on networks that block WebSocket**, also for guests.
- **People who share an address no longer use up each other's limit** for saves and comments.
- **A page never writes as somebody else who signed in on the same browser.** That includes comments and images. An open board asks to reload.
- **A board that is too large to save says so.** Before, it lost its connection again and again. Undoing the last change is enough to save again.
- **A wrong password says so.** Change Password and Delete Account show the error instead of reloading the page. The API answers `403`, not `401`.
- **"Embed" on a card copies a link that works.** It no longer copies a deleted or expired one, and says so when it could not copy. A deleted or expired embed says so too, instead of loading for ever.
- **Workspace settings keep what you typed.** Edits were lost when the page behind changed. A failed save or role change is reported, and the fields have their limits.
- **Templates of other people no longer offer Delete**, and a failed load or delete of templates says so.
- **Moving, starring, renaming, tagging and creating a folder say so when they fail.** A repeated tag name is a `409` with the reason. A failed restore from the version preview gives the button back.
- **Agents edit a participant, a class or an entity as one thing.** `view` lists each participant of a Mermaid sequence diagram once, and `edit` renames or removes both of its boxes, with its line and messages. Removing a class or a relation takes its multiplicities too. A longer name no longer covers the rows below it. This also works on Mermaid diagrams that a person imports from now on, and on elements with a very long text.
- **Mermaid mindmaps** no longer draw the icons and classes on their own line as nodes.
- **PlantUML imports.** A message from a participant to itself is visible. A relation to a package or a node ends at its box, without a second one, and nothing foreign is drawn inside it. Empty packages, interfaces inside a package and relations inside a node are drawn too. Relations between the same two things are drawn side by side, and a component and an interface can have the same name. A diagram with many relations between packages no longer freezes the tab, and a large one with many packages no longer fails. Diagrams with packages or nodes get a new layout.
- **Leaving a workspace leaves its work there.** When somebody leaves or is removed, their diagrams, folders and templates pass to the owner of the workspace. Their share links on its diagrams end, and so do the pending invitations that they made or that were sent to their email. An upgrade passes on the work of people who left before, and ends their links and the invitations that they made.
- **A share link never gives more than who made it has.** When a diagram moves or is transferred, or its workspace is deleted, the links of who can no longer open it end, and those of who can only read it become read-only. The links of its owner keep working.
- **Pending invitations end with the role.** When an admin of a workspace becomes an editor or a viewer, the invitations that they made and nobody used stop working. When the role of a member is lowered, the ones sent to their email stop working too. Accepting an invitation ends the others for the same email in that workspace.
- **Transferring a workspace with its content is all or nothing.** Before, it could change the owner and leave the diagrams behind.
- **The links of a new viewer are read-only.** When a member becomes a viewer, the editor links that they made in the workspace become viewer links.
- **Open boards follow every change of access.** Moving or transferring a diagram, or deleting an account, closes the board at once for whoever can no longer open or edit it, guests included.
- **A transfer or a move is all or nothing.** If a diagram or a template changes meanwhile, the request is refused and nothing is left half done.
- **Sign-in and sign-up give more uniform answers** when they refuse someone. A disabled account is only told so with its right password. A request to reset a password answers before the email is sent, and a failure to send it is in the server log.
- **The admin panel only accepts OAuth redirect URIs of the server itself.** An instance whose API has its own host has to set the new `API_HOST` variable to change them there; Kamal sets it. The ones already saved keep working, and the panel says why it refuses a value.
- **Only one first sign-up becomes admin,** also when two people sign up at the same moment.
- **When the last person deletes their account, the integration keys and webhooks of the instance go too.** Keys in environment variables stay, and with several backend containers the others can still use a deleted key for up to a minute.
- **Logs and error reports no longer have the tokens of links.** Password resets, invitations, share links and embeds show as `[hidden]`, in the backend, the frontend server and Sentry. A proxy in front of them, such as the one of Kamal, keeps its own log; the deploy guide says what to know.
- **An old password reset link stops working** after any change of the password or the email of the account, and one link never works twice.
- **Without an email provider, a production log no longer has the links.** It says that the email was not sent. The new `account:link` command prints the links of an email for whoever runs the instance; the deploy guide has the steps.

### Removed

- **"Admin Contact Email" in the site settings.** It was never saved, and nothing used it.

---

## [0.15.0] - 2026-12-26

Agents draw, read, change and discuss diagrams over MCP, on the same boards that people edit.

**Before you deploy it on an existing server:** make a database backup, and change the owner of the backend volumes. Both are explained under "Changed" below. Boards that are open during the deploy must be reloaded.

### Added

- **Search finds what is written on a board**, not only its title, without caring about case or accents. Titles come first. The MCP tool `find` does the same, and its parameter `title` is now `text`.
- **A command palette on the boards.** `Ctrl+/` or `Ctrl+Shift+P` (`Cmd` on a Mac) finds any action of the editor by its name, and also comments, sharing, version history, import from code and templates. `Ctrl+/` used to open the comments, which are now in the palette. "Export image" and `Ctrl+Shift+E`, which did nothing, open the export panel.
- **A trash for deleted diagrams.** A deleted diagram can be restored for 30 days, with its content, history, comments, images and share links. Meanwhile nobody can open it, not even through a link, an embed, the API or MCP, and it still counts toward the storage of its owner. Its open boards close with a message. `DELETE /v1/diagrams/:id` moves it to the trash too. **If you go back to the previous version, the diagrams in the trash show up again**, because it does not know about it.
- **An agent hears when its diagram is hard to read.** The answers of the MCP tools `draw` and `edit` name the shapes that overlap, the text that does not fit and the arrows that go through a shape, so the agent can fix it without looking at a picture first.
- **You see what the others are doing on a board.** Their cursor has a color of their own, moves smoothly and shows when they are idle. You also see what they have selected and what they point at with the laser. Click on someone at the top right to follow them.
- **Diagrams drawn by agents have an image.** They show a thumbnail on the dashboard without being opened first. The new MCP tool `image` lets an agent see the board, and `GET /v1/diagrams/:id/image` returns it as a PNG, for example for a README. The server draws it without a browser, in a process of its own that uses about 170 MB while it works and ends after a minute without work. Images pasted on a board appear as empty boxes, and text in some scripts, such as Thai or Hindi, does not appear.
- **A skill that teaches agents when to draw.** `skills/drawhaus` tells an agent to explain how parts work together, or what a fix changes, with one simple diagram, and not to draw what two sentences explain. The README says how to install it. The MCP server now gives a short version of the same advice to every agent.
- **Agents can change a part of a diagram.** The new MCP tool `edit` adds, changes or removes shapes and connections, and leaves everything else where it is, also what a person drew or moved. `draw` still replaces the whole board. What was there goes to the version history first.
- **Agents answer the comments on a board.** Over MCP, `view` lists the open comments with the shape or the connection that each one is about, and `reply` answers them. The answer appears on the open board, signed with the name of the API key: check the names of your keys before you connect an agent, because everyone on the board sees them. Only a person resolves a comment.
- **Agents connect over MCP, with nothing to install.** The backend serves it at `/mcp` with the same API keys as `/v1`. The tools are `draw`, `view` and `find`. `view` also describes what a person drew by hand, and says when a connection is only a guess. Settings shows the command for Claude Code when you create a key.
- **`POST /v1/draw`: agents draw without computing coordinates.** Send Mermaid, or a list of nodes and edges, and the server lays it out as editable elements with bound arrows. With `diagramId` it redraws a diagram: nodes keep their ids, so comments stay on them, and what was on the board goes to its version history first.
- **Sticky notes, a minimap and a new mobile toolbar in the editor**, from a newer version of Excalidraw. `/v1` accepts the `stickynote` element.

### Fixed

- **Your shape library stays.** What you added to the library of the editor was lost on reload. It is now saved with your account, so it is there on every board and browser. Libraries from libraries.excalidraw.com can be added too. Guests of a share link still have one only until they close the page.
- **The cursor of another person points at the right place.** It was sent as a position on their screen, so with another zoom, scroll or window size it pointed somewhere else. It also follows when someone moves the view with the wheel and keeps the mouse still. Boards that were open during the deploy must be reloaded to see cursors.
- **Images placed on a board are saved.** Only their place was saved, so after a reload, or for anyone else, they were an empty box. They now show for everyone who can open the board, also through a share link or an embed, and in a copy, an old version and an imported `.excalidraw` file. An image can have up to 5 MB, and a board up to 50 MB of them, and all the boards of one person up to 1 GB. They are kept in Postgres, so your database backups grow with them. Images placed before this version cannot be recovered, unless a browser still has that board open. Templates, Google Drive and the pictures that the server draws do not have them yet.
- **Comment markers sit on their element.** They were drawn to the left by the width of the sidebar and of any open panel, and far from arrows that go to the left. A click on one, or on the element of a comment, now centers it in the visible part of the board, at any zoom.
- **A comment names its element by the text on it.** It showed a code such as `#7F3A`. An element without text shows its type.
- **The import panel says the right thing about PlantUML.** It took a mind map for Mermaid, called every diagram a class diagram, and listed only class diagrams as supported. Its warning about a diagram without support also stayed, and blocked the import, after the code changed to Mermaid.
- **A board only shows content from known sites.** An embed is checked every time that it is drawn, and the HTML that an element can bring is left out. Microsoft Forms, which the last version of the editor added, is not on the list.
- **A board that an agent drew opens with the whole drawing in view.** It opened at 100% from the corner, with the title and the toolbar on top of the drawing. On a phone it also leaves room for the tools at the bottom.
- **An open board shows its new title at once** when an agent or another person changes it.
- **The title of a board no longer covers the toolbar.** A long one is cut, with the whole of it in the tooltip, and in a narrow window it goes below the toolbar.
- **Boards saved with the previous editor open again.** They failed with "Something went wrong loading the board", because the new Excalidraw could not read the search state that the old one saved. A board now loads only its elements, view, grid, drawing styles and export options, and drops what belonged to the session that saved it.
- **A `label` sent to `/v1` now shows on the board.** The API accepted it on shapes and arrows, but the board drew them empty. It is now saved as a text element bound to its shape, so it can be edited. A `label` without a `text` is rejected with a 400. Diagrams saved before this version keep their empty shapes until they are written again.
- **The `/v1` rate limit can no longer be avoided.** It counted by the `Authorization` header as sent, so a client that changed it on every request had no limit. It now counts per validated API key, still 60 requests per minute, and every request also counts toward a limit of 300 per minute per IP.
- **`/v1` accepts frames and embeds.** Reading a diagram with a frame and writing it back returned a 400.
- **Importing Mermaid no longer loses part of the diagram.** Flowcharts, sequence, class, state and ER diagrams now use the converter from Excalidraw instead of our own parsers, which dropped what they did not understand without a warning: `A & B --> C`, statements separated by `;`, the `@{ shape: … }` syntax, colors, notes, namespaces and messages inside a `rect`. Diagrams now import in black and white unless the code sets colors. Mindmaps keep our converter.

### Changed

- **Diagrams created through `/v1` are always marked as `api`.** The `mcp` mark used to depend on a header that any client could send; now only the MCP endpoint sets it.
- **The editor runs on an unreleased build of Excalidraw** (`0.18.0-6917251`), because the last stable release does not have these features. **Make a database backup before you deploy this version:** the previous one does not know sticky notes, so going back to it loses them. Boards that were open during the deploy must be reloaded, because the old editor stops when someone else adds a sticky note.
- **Both production containers run without root.** The backend runs as `node` and the frontend's nginx as `nginx`, still on port 80. An existing server must change the owner of its backend volumes **before** deploying this version, or database backups stop with only a log line to show for it; see [Upgrading a server whose backend ran as root](docs/guides/kamal-deploy.md#upgrading-a-server-whose-backend-ran-as-root).
- **Semgrep and Trivy findings now block a pull request.** Both jobs used to pass whatever they found. Accepted findings are suppressed next to the code, each with its reason.

### Removed

- **The `@rodacato/drawhaus-mcp` package.** It made agents compute raw Excalidraw coordinates and needed a GitHub token to install. Releases no longer publish it; versions already on GitHub Packages keep working against `/v1/`, without support. The MCP endpoint in the backend replaces it ([ADR-033](docs/adr/033-mcp-over-http-in-the-backend.md)).
- **The Billing tab in Settings.** It only said that a self-hosted instance has nothing to bill. An old link to it opens Profile.

---

## [0.14.0] - 2026-12-13

### Security

- **Linking GitHub or Google, and connecting Google Drive, now use the signed-in session.** The OAuth callbacks took the account to change from a cookie the browser could edit, so a crafted request could link someone else's account and then sign in as that user. Anyone running GitHub or Google sign-in should upgrade, then check for linked accounts that users do not recognize.

### Changed

- **Express 5 and a dependency refresh.** The backend moves to Express 5.3 (`validateQuery` now shadows the getter-only `req.query` on the instance), and `@sentry/vite-plugin` to 11 to match the Sentry 11 SDKs. The `@types/cookie` stub is removed because `cookie` 2 ships its own types. The production images move to Node 26.14.0, with the backend pinned to Alpine 3.24 because 3.25 drops the PostgreSQL 16 client that backups use; local development and CI stay on Node 24. `@excalidraw/mermaid-to-excalidraw` moves to 3.
- **Logs follow the shared JSON contract.** Level is a string, `time` is ISO-8601, `pid`/`hostname` are dropped, and the per-request child logger carries `request_id` (was `requestId`). Errors are logged as `logger.error({ err }, "message")` so the stack stays inside one JSON line, and a new final Express error handler replaces the default one that printed multi-line stacks. Requests to `/metrics` and `/health` are no longer logged.
- **`/metrics` is fail-closed in every environment.** Without `METRICS_TOKEN` it returns 404 (it used to be open outside production); a wrong token returns 401.

### Fixed

- **Share-link editors are told when collaborators touch their unsaved work.** A guest editing through a share link now gets the same notices as a signed-in editor: a teammate changed or deleted an element they were editing, or a replace (snapshot restore, API or MCP write) discarded their unsaved changes. Read-only users no longer get any of them, because they have no edits to lose.

---

## [0.13.1] - 2026-10-24

### Changed

- **Workflows follow one `Category · Name` taxonomy and are hardened.** `ci.yml` is `CI · Test`, `quality.yml` is `ci-quality.yml` (`CI · Quality`), `docker-build.yml` is `ci-docker.yml`, `e2e-full.yml` is `ci-e2e.yml` (`CI · E2E Nightly`), `deploy.yml` is `cd-deploy.yml`, `publish-mcp.yml` is `release-mcp.yml` and `pages.yml` is `site-pages.yml`, so the Actions sidebar groups by what a failure means. Job names are unchanged, so the required checks (`Validate`, `E2E Tests`) keep working. Every `uses:` is pinned to a full commit SHA (Dependabot keeps bumping them), checkouts no longer persist credentials, the remaining workflows gained timeouts and concurrency, and `CI · Quality` now runs actionlint and zizmor.
- **The brand source moves to `design/brand/`.** It sits with the rest of the design work; `design/brand/README.md` is the entry point and now adds a voice-and-messaging summary and an asset map of every runtime copy (`apps/frontend/public/brand/`, the Pages site) and the script that generates it. The site scripts, the Pages workflow path filter and the docs point at the new location. A portable kit, if ever needed, is generated into the gitignored `design/brand/dist/`.

- **Node.js is pinned to 24.22.1 and dependencies are refreshed.** The Dockerfiles, `.nvmrc`, `engines` and the devcontainer agree on the version that carries the October 2026 Node.js security fixes. The lockfile moves to the latest in-range versions, and `cookie` 2, `node-pg-migrate` 9 and Sentry 11 are adopted. Sentry's new `dataCollection` defaults would send more data than before, so both SDK inits set it explicitly to keep cookies, bodies and user info off.

### Fixed

- **Moving a diagram into a folder now respects its workspace.** A workspace diagram can no longer be moved into a personal folder or another workspace's folder, and folders created by other members of the diagram's workspace are accepted instead of returning 403.
- **Transferring diagram ownership validates the new owner.** A nonexistent or disabled user now gets 404 instead of a 500 foreign-key error or silently becoming owner.

- **Share links can be managed by the diagram owner.** The owner can now list and revoke every link of a diagram, including ones an editor created; editors list and revoke their own. The share dialog no longer shows "Could not load the share links" to editors, and a clipboard failure after a link was created no longer says the link could not be created.

- **Boards larger than 1 MB save over the socket.** The socket server now accepts the same 5 MB payload as the REST API instead of dropping the connection and reconnecting in a loop.

- **Accepting a workspace invitation is safe to repeat and to race.** An invitation is claimed atomically, so only one of two simultaneous accepts succeeds; accepting never lowers an existing member's role or the owner's; and a new member is refused when the workspace is already at its member limit.

- **Snapshot and duplicate errors are no longer server errors.** Hitting the named-snapshot limit answers 409 with its message, duplicating a missing diagram answers 404, and the copy lands in the workspace and folder only when the user may use them, otherwise in their personal space.

- **Realtime edits re-check access before saving.** A socket's role used to be cached for the whole connection, so a demoted or removed member, or a guest on an expired share link, could keep saving. `save-scene` now re-verifies the account's role or the share link, and removing a workspace member or changing their role closes their open boards with an `access-changed` notice.
- **Comment actions stay inside their own diagram.** Replying to, resolving or deleting a thread now requires the thread to belong to the diagram in the request, and live updates go only to that diagram. Guests on a share link who try to comment over the socket get a "Sign in to comment" message instead of a generic failure.
- **Changing your password signs out your other sessions** (the current one stays), and their open boards are closed.
- **A failing settings lookup no longer risks crashing the server.** `/api/site/status` and the setup lock hand database errors to the error handler, and idle Postgres connection errors are logged.
- **Profile email changes are stored lowercased**, matching login and registration, so the same address can no longer be taken twice in different cases.
- **The public API keeps `<` and `>` in element text.** Text such as `List<String>` or `x < 5 and y > 3` was being mangled by HTML-tag stripping; Excalidraw draws text on a canvas, so it is now stored as sent.

---

## [0.13.0] - 2026-10-15

### Fixed

- **The MCP package can be published and installed.** It was named `@drawhaus/mcp`, but GitHub Packages only accepts a scope that matches the repository owner (`rodacato`; `drawhaus` is another account), and the tag-triggered publish failed for v0.11.0 and v0.12.0. It is now `@rodacato/drawhaus-mcp`; install with `npx @rodacato/drawhaus-mcp` after `~/.npmrc` points `@rodacato` at `npm.pkg.github.com` with a token that has `read:packages`. Separately, it listed the unpublished `@drawhaus/helpers` as a runtime dependency and left the import external, so even a successful publish would not have installed. Helpers is now bundled into the build and `dagre` declared directly. Verified by packing the tarball, installing it outside the monorepo and calling `validate_elements` over stdio. Anyone who configured the old name must switch to the new one.

- **The editor's drawer panels report failures and confirm destructive actions.** Version History shows load errors with a retry and toasts failed create, restore, preview, rename and delete instead of ignoring them, and deleting a version asks first. Export failures are announced as errors rather than shown in the success box, Import from Code confirms before replacing the canvas and keeps import-time failures apart from syntax errors, and the drawer has a name and one title style. Background swatches, grid sizes, format pills and the version buttons have names, a pressed state and 32 px targets, and Save as Template uses the shared select.

- **The project site no longer promises what the page cannot deliver.** The REST example now sends the `X-Drawhaus-Client` header the public API requires (without it the first request answered 400), and the MCP example shows the `~/.npmrc` registry line `npx` needs for GitHub Packages. Captions and alt text describe what the screenshots actually show, the hero image is named for the PlantUML import it displays, MCP and Kamal are glossed once, a line says what Drawhaus is relative to Excalidraw+, and Brand guide moves out of the main nav to the footer. README badges follow the real React 19, Vite 8 and TypeScript 6. The screenshots themselves still predate the Ocean Ink brand and need regenerating with `npm run screenshots` in `e2e/`.

- **Comment failures are no longer silent.** A failed load shows a retry instead of “No open comments”, a post or reply the server drops (rate limit, error) toasts and keeps the typed text, and the socket sends `comment-rejected` to the sender. Deleting a thread asks first and names the replies it takes with it, the dead Filter, Mention, Emoji and Attach buttons are gone, the tabs have tab semantics, the textareas have labels and a 5000 character cap, icon buttons are 32 px, and resolved threads are muted with a token instead of `opacity-60`.

- **Design review findings D1–D40 are fixed in the app.** Password fields share one `PasswordInput` with a named, pressable show/hide button; alerts and toasts announce themselves; hover-only controls reveal on focus and touch; overlays share one focus-trapping `Dialog`; the auth pages, Setup and Not found share one `AuthShell`; Spanish UI copy is English; raw palette colors are tokens; the canvas follows the app theme. Admin tabs show a retryable error instead of an empty or endless state, revoking an API key asks first, site settings validate numbers and the cron expression, and a failed share link has its own state. The Style Guide page and Setup's Error Monitoring card are gone. The e2e visual snapshots need regenerating (`npm run test:update-snapshots`).

### Changed

- **CI runs only the e2e smoke subset on pull requests and pushes.** The full Playwright suite (about 190 tests, one worker) made every PR wait for it. The `@smoke` tests in `e2e/tests/smoke/` still gate each PR; the full suite is its own workflow, `e2e-full.yml`, which runs nightly at 08:00 UTC, on every push to a `release/*` branch and through _Run workflow_. It is not a required check, so `RELEASING.md` asks to read it before tagging.

### Added

- **A design-first workflow in `design/`.** The Ocean Ink brand existed in code, in the brand guide and in a kit, but there was no design source a screen could be checked against. `design/ui-kit.lib.pen` now mirrors the tokens (light and dark, alpha tints, the contrast pairs measured from the token values) and the shared components of `lib/ui.ts`, `ToggleSwitch`, `Toast`, `ConfirmDialog` and `BrandLogo` as Pencil components. `design/flows/` draws auth (8 screens), dashboard (4), editor (5), share (5), the setup wizard (4) and settings with its admin tabs (15) as the code renders them, with copy taken from the source and each state's owner found in the code first. Forty findings the drawing surfaced are numbered in `design/DECISIONS.md` (twelve are real bugs, among them a share link that is cached forever and keeps being copied after it is revoked, share failures that are silent, an expiry field the API rejects without telling the user, alerts that are never announced, and hover-only controls unreachable by keyboard); `design/CODE_CHANGES.md` is the work order, with measured counts. Nothing in the app changed.

- **The Ocean Ink brand is applied to the app.** Looped d logos, favicon and locally served Sora, Inter and JetBrains Mono (with their OFL licenses, replacing the Google Fonts request) come from `apps/frontend/public/brand/`, synced from the brand generators by `node site/sync-app-brand.mjs`. Shared UI roles (`primary`, `surface`, `border`, `text-*`, semantic colors) now resolve to the brand roles, with the dark mapping on the existing `:root.dark`; action and danger buttons pair with `text-on-primary` / `text-on-danger` so dark-mode labels keep their contrast, form controls get a 3:1 border, and a global `:focus-visible` ring. The editor shell and share panels drop their hard-coded indigo/blue/gray/white for the same tokens, so they follow the theme. Muted text was darkened to pass AA. The admin style guide reads swatches from the live CSS variables. Open Graph and Twitter metadata now point at the absolute Pages social card. Excalidraw content, collaborator colors, permissions and link expiry are untouched. Docs: `docs/BRANDING.md`, including the manual GitHub social-preview upload.

- **A project site on GitHub Pages** (`site/`, published by `.github/workflows/pages.yml` to `rodacato.github.io/drawhaus`). The app's landing page is only reachable once an instance is running, so someone arriving from the repo with nothing installed had no page that answered "what is this and should I run it". One static page, plain HTML and CSS with no framework and no build step beyond `site/build.sh`, which copies the screenshots out of `apps/frontend/public/screenshots/` at build time rather than duplicating them into the repo — so a Playwright regeneration cannot leave the site showing stale UI. It carries what a self-hoster actually needs: the honest scale of the project (one maintainer, v0.12, no company), the three-command run path, a "what this is not" section taken from `VISION.md`, and links to the files a skeptical reader checks first (`docker-compose.yml`, the env-var table, the ADRs, `SECURITY.md`). It deliberately drops the app landing's SaaS framing: no Sign In / Get Started nav, no FAQ, no feature count inflated past what ships. The brand's Accent Coral is used as `BRANDING.md` §3 specifies, and the geometric mark is derived from the icon's own shapes rather than invented. Accessibility was checked rather than assumed: text colours are verified against WCAG AA by computation (the app's `--color-text-muted` fails it at 2.44:1 and was not reused), `prefers-reduced-motion` is honoured, the copy buttons have a failure path for when the clipboard is unavailable, and the page has zero horizontal overflow at 400px. The CI job fails the build if the page references a file that would 404.

- **An admin surface for webhooks** ([ADR-030](docs/adr/030-write-only-webhook-secrets.md)). Until now a webhook could only be created by calling the repository, which made the delivery machinery unreachable. Site Settings gains a Webhooks panel beside Integration Secrets: register an endpoint with a description and event checkboxes, pause or resume it, delete it, read its delivery log, and send a signed test event that answers while you are still looking at the screen. The API behind it is `GET`/`POST /api/admin/webhooks`, `PATCH`/`DELETE /api/admin/webhooks/:id`, `POST /api/admin/webhooks/:id/secret`, `GET /api/admin/webhooks/:id/deliveries` and `POST /api/admin/webhooks/:id/test`, all behind the existing admin guard with Zod on every input and `checkWebhookUrl` as the single URL validator, so a malformed URL, a non-`http(s)` scheme and embedded credentials each come back as a 400 naming the reason. The signing secret is generated server-side — the admin does not choose it — and returned exactly twice in its life, at creation and at regeneration; the serializer whitelists seven fields and a route test asserts that exact key set, so widening it fails loudly rather than quietly leaking a signing key. A `secret` smuggled into a `PATCH` body is stripped by the schema before it can reach the repository. The test event signs a `webhook.test` envelope and goes straight through the sender rather than the outbox, because the point of it is an answer now, not a delivery row in two minutes. Without `ENCRYPTION_KEY` the panel explains why webhooks are unavailable and the mutating endpoints answer 400, the same way integration secrets already degrade, instead of erroring or rendering an empty registry.

- **Webhooks for diagram events, delivered from a Postgres outbox** ([ADR-029](docs/adr/029-webhook-outbox.md)). An admin-registered endpoint is now notified of `diagram.created`, `diagram.updated`, `diagram.deleted`, `diagram.shared` and `template.created`. The five emission points were opened by this change — `CreateDiagramUseCase` and `DeleteDiagramUseCase` had no hook of any kind, and the spec's claim that they already existed was wrong, as was its suggestion to build on the `RealtimeNotifier` port, whose events are scene-shaped and share nothing with entity lifecycle. Each use case calls a fire-and-forget `WebhookDispatcher`, modelled on `AuditLogger.log`, after its write commits; a subscriber that is down, slow or returning 500 can never fail, slow or roll back the user's request. The dispatcher inserts one `webhook_deliveries` row per subscriber under a shared event id, and a 10-second `node-cron` poller drains the table, claiming rows with `SELECT ... FOR UPDATE SKIP LOCKED` — so the open question of whether production runs more than one backend instance does not apply here, and nothing depends on Redis, which is optional (ADR-021) and would have left the retry queue half-working on most self-hosted installs. A claim is a lease rather than a status change: it counts the attempt and pushes `next_attempt_at` out by 60s, so a process that dies mid-delivery releases its work instead of stranding a row. Three attempts with 30s/120s backoff, then the row is dead-lettered in place with its last error, which makes the outbox the failure log the spec asked for. Bodies are signed HMAC-SHA256 in Stripe's shape — `X-Drawhaus-Signature: t=<unix>,v1=<hex>` over `${t}.${body}`, so a captured body cannot be replayed — with a per-webhook secret stored AES-256-GCM encrypted under `ENCRYPTION_KEY`, the same mechanism integration secrets already use; without that key the feature is off. Payloads carry metadata only (never scene elements), and `diagram.shared` deliberately omits the share link's token, which is the capability to open the diagram. `diagram.updated` fires on API and MCP writes only: realtime canvas saves take the socket `save-scene` path and emit nothing, so a board edited all day produces no webhook traffic. On SSRF: non-`http(s)` schemes and URLs with credentials are refused, redirects are never followed, requests time out at 10s, and the response body is discarded unread so the admin-readable delivery log cannot become a way to read whatever the instance can reach; private and link-local addresses are deliberately still allowed, since calling a service on your own network is the point of a self-hosted webhook. Delivery is proven against a real local HTTP server that verifies the signature itself, and the repository against real Postgres, including that a row another transaction holds is skipped rather than waited on. No new HTTP endpoints — registration and the dead-letter view are a separate change.

- **Open boards are told about writes that did not come from their room** ([ADR-027](docs/adr/027-realtime-notifier-port.md)). A `RealtimeNotifier` port (`sceneReplaced`, `snapshotRestored`, `snapshotCreated`, `commentChanged`) with a single Socket.IO adapter replaces the mutable `IoHolder` that `snapshot.routes.ts` declared and `main.ts` filled. A content `PATCH` — REST save fallback, public API, MCP — now broadcasts `scene-from-db` to the diagram's room with the new elements, appState, scene id and the revision ADR-026 bumped it to, so the board updates without a reload instead of waiting for its next save to be refused. A title-only update notifies nothing: it never touches a scene (ADR-025), and the use case tests both halves. The REST comment routes (create, reply, resolve, delete) broadcast for the first time, matching the socket handlers' events, so a comment written while the socket is down is no longer invisible until a reload. Two notes carried in the ADR rather than fixed here: a client with unsaved local edits loses them silently when the broadcast lands (that is ADR-026's rule — merging is what resurrected deleted elements), and `POST /comments/:threadId/like` still reaches nobody, having no socket counterpart to mirror. The adapter is proven against a real Socket.IO server and client rather than a stubbed `io`.

- **A backend test tier that runs against real PostgreSQL.** No test ran SQL: every `pg-*.ts` repository sat at 0% coverage, and the in-memory fakes had drifted from the queries they stand in for. `npm run test:pg --workspace=backend` runs `src/__tests__/postgres/*.pg-test.ts` serially against `DATABASE_URL`, defaulting to the devcontainer's `drawhaus_test`. The hermetic `npm test` glob (`*.test.ts`) does not match those files. Before any query the run refuses a database whose name, as `pg` resolves it, does not end in `_test`. It then creates the database if missing, drops and rebuilds the schema from the migrations, and truncates every table except `schema_migrations` between tests. Repositories share the global pool and open their own transactions, so per-test rollback is not an option. CI's Validate job runs the tier against a `postgres:16-alpine` service. A `DiagramRepository` contract runs the same `findAccessRole`, `findByUser` and `search` assertions against the in-memory fake (in `npm test`) and Postgres. It caught the fake ignoring workspace members and searching only the caller's own diagrams. The fake now takes the workspace store and applies the SQL's visibility and role-mapping rules. The first Postgres tests cover the riskiest SQL. `updateSceneMerged`: concurrent saves all survive, and a save that waits on another transaction's row lock merges into what that transaction committed. ADR-025's `update`: a content update writes one first scene, seeded from the row and mirrored back, and a second writer waits on the diagram row instead of creating a second scene; a title-only update never touches a scene. Also covered: expired sessions are deleted on lookup, snapshot latest / named counts / `purgeAuto` keep rules, migrations applied from an empty schema, and what deleting a user or a workspace does to its diagrams. The locking and escaping tests were checked by removing `FOR UPDATE`, `FOR NO KEY UPDATE` and `escapeLike` in turn: each removal fails them.

- **The Playwright E2E suite runs in CI again, and now covers live collaboration on the real canvas.** It had been disabled because it failed on a fresh database. Global setup made `e2e@` the admin through `/setup`, then registered `admin@` on the page's own request context, which swapped the session cookie, so promoting `admin@` ran as `admin@` itself and silently got a 403; every admin and role test failed. 67 conditional `test.skip` guards and serial chains hid missing data, and several tests asserted nothing. Every test now creates its own data through fixtures (`createUser`, `adminApi`, `openAs`) whose helpers throw on any non-2xx, so any single test runs on its own. Locally the suite refuses a database whose name does not end in `_e2e`/`_test` (default `drawhaus_e2e`, wiped on each server start), reuses a running server only with `E2E_REUSE_SERVER=1`, and starts the backend without the developer `.env`, so Redis is used only when `REDIS_URL` is set. New canvas specs drive Excalidraw through the UI with two browser contexts and decode socket frames. The product bugs they found are pinned as `test.fixme` with the bug in the title: a cold load leaves the board in view mode; a drag's final version never reaches collaborators; a teammate mid-drag keeps an element someone deleted; Ctrl+S reports saved before the server acknowledges; workspace viewers emit scene edits; undo removes a teammate's change; Mermaid flowcharts with unlabeled nodes import as nothing; and the 401 interceptor sends signed-out visitors of `/forgot-password`, `/reset-password`, `/workspace-invite`, `/privacy`, `/terms` and `/self-host` to `/login` (the committed forgot-password visual baseline is a screenshot of the login page).
- **Prettier adopted as the repo's formatter.** The devcontainer already shipped `esbenp.prettier-vscode` while the repo had no Prettier dependency, config, or `.editorconfig`, so enabling format-on-save would have reformatted files against defaults nobody had chosen. Adds `prettier` at the root with `.prettierrc.json` (`printWidth: 100`, chosen to match the existing code — p90 line length is 78 — so the reformat stays minimal) and `.prettierignore`, plus `format` / `format:check` scripts. `eslint-config-prettier` is appended to both `eslint.config.mjs` files so ESLint stops asserting stylistic rules Prettier now owns. The devcontainer gains `editor.formatOnSave` with Prettier as the default formatter and `source.fixAll.eslint` on save. Applied across the repo in a separate commit (451 files).
- **Prometheus metrics via `prom-client`** (opt-in). With `METRICS_ENABLED=true` the backend exposes `GET /metrics` with `collectDefaultMetrics()` (process memory / GC / event-loop lag), an `http_request_duration_seconds` histogram labelled by `method` / matched-`route` / `status_code` (label cardinality bounded by using the route pattern, never the raw URL), and a `drawhaus_active_collaborators` gauge tracking live Socket.IO collaboration clients — the product's core value and main load driver. `/metrics` rides the public hostname (same `PORT`, behind kamal-proxy/Cloudflare) gated by a bearer token (`METRICS_TOKEN`), so a self-hosted Prometheus scrapes it like any external service and the setup survives a host migration with no network rewiring; in production the token is required (no token → 404, never unauthenticated exposure). Disabled by default — left off there's no endpoint and no instrumentation overhead. Adds `prom-client@^15.1.3`.
- **Node.js 24 (current LTS) unified across the toolchain.** Adds `.nvmrc=24` at the repo root; bumps `.devcontainer/devcontainer.json` and all three GitHub Actions workflows (`ci.yml`, `quality.yml`, `publish-mcp.yml`) from `node-version: 22` → `24`; adds `"engines": { "node": ">=24" }` to the root `package.json`, `apps/{backend,frontend}/package.json`, and all four `packages/*/package.json` (previously `>=18`). Application Dockerfiles (`apps/backend/Dockerfile`, `apps/frontend/Dockerfile`) were already on `node:24-slim` — no change there. The Dependabot PRs proposing Node 26 are deferred until Node 26 becomes Active LTS in October 2026.
- **`drawhaus-frontend` SonarQube project** scanned by `quality.yml` (`workflow_dispatch`). Adds `apps/frontend/sonar-project.properties` and a `Scan frontend` step alongside the existing backend scan. Frontend uses `sonar.javascript.skipTypechecking=true` and `sonar.javascript.node.maxspace=8192` to dodge the type-aware OOM caused by three.js/excalidraw/dagre type graphs — trading type-aware rules for a scan that completes. Packages remain unscanned for the same reason.

### Fixed

- **Setup wizard.** Finishing setup no longer navigates to the dashboard when the request fails: the error is shown and the button works again. A failed "Skip for now" shows its error too. The step 3 note saying integration secrets were "coming soon" is gone (they are already in Admin settings), the checkboxes have a visible border, and the progress row no longer overflows the card.

- **Board callbacks no longer run from the render the socket listeners were bound in.** `eslint-plugin-react-hooks` now runs in the frontend lint (`rules-of-hooks` as an error, `exhaustive-deps` as a warning), and its 26 findings are fixed, with no suppressions. Three changes alter behaviour:
  - **Scene manager.** It bound `onConflict`, `onRemoteDelete` and `onEditsReplaced` once per socket generation, so a conflict, remote-delete or discarded-edits toast called whichever callback existed when the socket connected. They now go through `useEffectEvent` and always reach the latest render's callback, without re-subscribing listeners.
  - **Offline snapshot.** The same applies to its five-minute grace timer and its `beforeunload` save: both read the user and callbacks from when they fire, not from when the connection dropped.
  - **Socket connection.** `useSocketConnection` depended on `diagramId` while reading `joinMode`, which callers rebuild as an object literal every render. It now depends on the room id, share token and guest name themselves.

  The other findings were stable refs and the `SceneSync` instance added to dependency arrays, where nothing changes at runtime. Two new tests fail against the previous hooks: the scene manager and the offline snapshot each receive a callback swapped in after their listeners were bound.

- **A board tells you when a replace threw away your unsaved changes.** ADR-026 makes a scene from a new revision — a snapshot restore, an API or MCP content write — win over local edits computed before it, and ADR-027 made that land immediately instead of one debounce later. `useSceneManager` honoured the rule in silence: it short-circuited `localEdits` to `[]` before computing what it was discarding, so it could not even tell whether there had been anything to discard. It now computes the pending edit ids first and reports them, and the board raises a toast naming how many elements were lost. A replace that finds nothing unsaved — a plain restore, a reconnect, a `scene-from-db` on the same revision — still says nothing. The ids come from `SceneSync.editedIds`, not from the elements still on the canvas, so an element deleted here and not yet saved is reported too, although the replace brings it back rather than removing it. The discard itself is unchanged: merging is what resurrected the elements an API write had removed, which is the whole point of ADR-026. Nothing is stashed — the `drawhaus_scene_<id>` cache is the offline fallback the board reloads from, and writing discarded elements into it would put back exactly what the replace deleted.
- **A save the server refuses is unsaved again, so it is retried instead of sitting on `Error`.** Since ADR-028 the client knows a save failed, and could still do nothing about it: `persistScene` clears the unsaved marks before it emits — deliberately, because the save carries the scene as of emit time and edits made during the 5 s ack window are genuinely unsaved — so a refusal or a timeout left the content marked saved, `scheduleSave`'s `sync.hasUnsaved()` guard false, and the badge on `Error` until the user happened to draw something. `markSaved()` now returns the ids it cleared together with the baseline they belong to, and a failed save hands that back to `SceneSync.restoreUnsaved()`, which unions them into the unsaved set — marks added while the save was in flight are untouched. It is a no-op when a replace has reset the baseline in between, so a `stale` refusal (whose `scene-from-db` arrives alongside it) does not resurrect the edits ADR-026 just discarded. The failure also re-arms the debounce once, so a transient failure retries on its own; a refusal the server will never accept (`forbidden`, `not-in-room`) costs one extra attempt and then waits for the next real edit. Two saves can be in flight when the debounce fires during an ack wait, and each callback wrote `saveState` unconditionally, so a late `{ok:false}` from the first could overwrite the `saved` a newer save had already set; only the newest save now owns the badge.
- **Excalidraw's canvas fonts are served by Drawhaus instead of esm.sh.** Excalidraw 0.18 loads Excalifont, Nunito, Lilita, Comic Shanns, Cascadia, Liberation, Virgil and the Xiaolai CJK subsets at runtime from `window.EXCALIDRAW_ASSET_PATH`, and falls back to `https://esm.sh/@excalidraw/excalidraw@<version>/dist/prod/` when it is unset. Drawhaus never set it, so every board open contacted a third-party CDN, and an offline or firewalled instance drew text in fallback fonts. The Vite build now copies the package's `dist/prod/fonts/` into `dist/excalidraw/fonts/` (13 MB, almost all Xiaolai subsets, each fetched only for characters on the board), the dev server serves the same files from `node_modules`, and `main.tsx` sets the asset path to `/excalidraw/` before anything imports Excalidraw. The frontend nginx now sends `Content-Security-Policy: font-src 'self' https://fonts.gstatic.com`, so fonts from any other host are refused; gstatic stays because `index.html` loads the UI fonts from Google Fonts. An E2E test opens a board with Excalifont text and asserts the font comes from the app's origin and nothing is requested from esm.sh.
- **Signed-out visitors can reach password recovery, workspace invitations and the legal pages again.** The axios 401 interceptor sent every signed-out visitor to `/login` from any path outside a hand-kept list (`/`, `/login`, `/register`, `/setup`, `/share`, `/embed`). `AuthProvider` asks for `/api/auth/me` on every page load, and that request answers 401 when signed out. So `/forgot-password`, `/reset-password/:token`, `/workspace-invite/:token`, `/privacy`, `/terms` and `/self-host` bounced to the login page, including the Terms and Privacy links in its own footer. Password recovery was broken for exactly the people who need it. The interceptor no longer knows any paths. It notifies `onUnauthorized` subscribers, and `ProtectedLayout` is the only subscriber: while mounted, it sends a 401 to `/login` with a full reload, which drops the stale user a mid-session expiry leaves in context. Nesting a route under `ProtectedLayout` in `router.tsx` is now the single place that makes it protected, both for the first render and for later 401s. A new page is public unless it is nested there. The six `test.fixme`s pinning this bug are real tests again. The forgot-password visual baseline, which was a screenshot of the login page, has been regenerated. At the suite's 5% pixel tolerance the login page still matched that baseline, so the visual test now asserts the "Reset your password" heading before comparing.
- **A board opens editable for its owner and editors, and viewers stay silent.** `BoardEditor` passed `canEdit: true` to the collaboration layer while the real role arrived later from `room-joined`, so every workspace viewer ran the editor save path and emitted `scene-delta` / `save-scene` frames (the server dropped them). `initialData` also started every board in view mode, and the effect meant to lift it ran once at mount, before the lazily loaded Excalidraw API existed, so owners and guest editors cold-loaded in view mode. The collaboration layer now derives `canEdit` from the role the room join grants (read-only until it answers), stops broadcasting and saving without it, `flushSave` included, and hands Excalidraw a `viewModeEnabled` prop (`!canEdit || following`), which Excalidraw applies at mount and on every change regardless of load order.
- **Undo no longer reverts a teammate's change.** None of the `updateScene` calls that apply a collaborator's delta, the server's scene, a snapshot restore or a followed viewport passed `captureUpdate`, so Excalidraw used its default, `EVENTUALLY`, and folded them into the next local undo step: undoing your own rectangle also removed the one a teammate drew just before it. Every remote or system update now goes through `applyRemoteScene()` in the new `lib/excalidraw.ts` adapter, which passes `CaptureUpdateAction.NEVER`, the value Excalidraw documents for remote updates and scene initialization. The adapter types the canvas API as Excalidraw's own `ExcalidrawImperativeAPI` instead of the hand-written subset `lib/types.ts` declared.
- **An element you delete no longer comes back when a collaborator's older copy arrives.** Incoming deltas and full-scene updates were merged against `getSceneElements()`, which returns only live elements, so an element deleted here was missing from the local side of the merge and a stale remote copy was appended as if it were new. Merges now run against `getSceneElementsIncludingDeleted()`, where the deletion is a tombstone one version up that outranks any older copy, while a newer copy (a teammate's undo) still restores it. The unit-test stub returned deleted elements from `getSceneElements()`, unlike the real API, which is why no test caught it; it now mirrors the API.
- **Collaborators converge on the same element copies and z-order.** `mergeElements` and `mergeDelta` compared only `version` and kept the local copy on a tie, so two replicas holding different copies at the same version each kept their own forever. Both now apply Excalidraw's own `reconcileElements` rule through a shared `remoteWins()`: the higher version wins, and on equal versions the lower `versionNonce`. They also return elements in fractional-index order when every element has one, the order Excalidraw keeps its scene in, so z-order converges as well. A test replays four updates in all 24 orders, through full scenes and through deltas, and gets one result. `mergeDelta`'s orphan cleanup rewrote arrow bindings and group ids on the caller's element objects in place, without a version bump; it now returns new objects one version up (same nonce, so every replica produces the identical copy) and leaves its inputs untouched. The server-side merge in `updateSceneMerged` shares these helpers.
- **A drag's final position reaches collaborators, and a client no longer re-saves what it only received.** `useSaveManager` diffed each change against the element objects it had last sent, but Excalidraw mutates elements in place while dragging, so the kept "previous" copies moved along and the diff found nothing: in the E2E run a drag that ended at version 10 had broadcast only version 4. The baseline also started empty, so the first change of any kind made a client broadcast and re-save the whole scene it had just received. A `SceneSync` baseline now records, per element id, the version last sent or received and which local edits no save has carried yet; a change is whatever differs from it. The throttled broadcast reads the current scene when it fires, the save flushes it first and is skipped when nothing local is unsaved, and copies applied from the room are recorded as shared once applied. That also retires the echo-suppression counter that six call sites bumped around `updateScene` and released on a timer. `flushSave` (Ctrl+S) now saves deleted elements too, so a delete persists as the tombstone that outranks older copies.
- **The "someone modified an element you were editing" toast only fires when you were.** `mergeDelta` reported a conflict whenever the remote copy won and the local version was above zero, which is every real element, and the board toasted each one. A conflict now means a different remote copy replaced an element with local edits not yet saved: `mergeDelta` takes the edited ids from `SceneSync`. The remote-delete toast is limited the same way.
- **A save in flight during a restore no longer brings back what the restore removed.** A snapshot restore, and an API or MCP content `PATCH`, replace a scene, while `save-scene` merges by element version with no tombstones. A save computed before the replace and arriving after it therefore put the removed elements back on the server for good: every canvas showed the restore, and the next reload undid it. Scenes now carry a `revision` that only replaces bump. `scene-from-db` sends it, clients tag `save-scene`, `scene-delta` and `scene-update` with the revision their copy is based on, and the server checks it inside the same `SELECT ... FOR UPDATE` transaction that merges, so a save that waited on the replace's row lock is judged against what that replace committed. A stale save writes nothing and its sender gets the current scene back instead of `scene-saved`. Clients drop relayed deltas from an older revision; a scene from a new revision replaces their unsaved edits, while a plain reconnect keeps them. A payload without a revision is merged unchecked, so a tab open since before the deploy keeps saving until it reloads. This also narrows ADR-025's open end: an API write to an open board is no longer undone by that board's next save. See [ADR-026](docs/adr/026-scene-revisions.md).
- **Deleting an element a teammate is dragging now sticks.** ADR-022 promised "delete wins", but the code only honoured that for elements dropped from the array, never for the way Excalidraw actually deletes: marking the element and bumping its version. So a delete and a drag in flight at the same time just traded versions — the dragger's next frame outranked the tombstone and the element came back on both canvases, and on the server. `mergeDelta` now takes a remote tombstone over a local copy that has unsaved local edits, whatever the versions say, and bumps it past both so the deleter's replica settles on the delete instead of answering with its live copy. An undo that brings an element back is untouched: it is a live copy arriving over a local tombstone, which the version rule still decides. Elements nobody here was editing follow the version rule too.
- **Guest editors now get interval snapshots and no longer reach Drive sync.** `save-scene` passed a guest's `guest_<socketId>` id as the interval snapshot's author, into the `diagram_snapshots.created_by` UUID column. Postgres rejected it (22P02) and the handler's `.catch(() => {})` swallowed the error, so boards edited only by guests never got an interval snapshot. The same id went to Drive sync, whose settings lookup failed the same way, and the Postgres error text reached the guest in `drive-sync-status`. A guest's save now records the snapshot with no author, as the close snapshot already did, and skips Drive sync; both handlers read the guest flag through one `accountUserId` helper. The tests never caught it because the in-memory snapshot and Drive backup fakes accepted any string; they now reject a non-UUID user id the way Postgres does.
- **Diagram listings filtered by folder but not by workspace are newest first again.** `GET /api/diagrams?folderId=…` without a `workspaceId` (a folder, or `null` for the root) used `SELECT DISTINCT ON (d.id) … ORDER BY d.id, d.updated_at DESC`. Its member join was not filtered by user, so `DISTINCT ON` was needed to drop the duplicate rows, and the result came back in UUID order. Every other listing is ordered by `updated_at DESC`. The branch now filters the member join by user and orders like the rest. The dashboard always sends a `workspaceId` and `/v1` always uses the key's workspace, so only direct API callers saw it. Found by the new Postgres tier.
- **Backend test runs can no longer hang CI.** #148 bounded `pg` connection attempts, yet CI still hung intermittently: #154's Validate job had every test passing and then sat until its 20-minute timeout, because the test process never exited. The job sets no `DATABASE_URL`, so the fallback read in `getBackupConfig` resolved the default host `db` through the runner's DNS, and a slow `EAI_AGAIN` left handles that kept the process alive — the blackhole-host reproduction behind #148 never exercised a DNS failure. The backend test scripts now point `DATABASE_URL` at `127.0.0.1:1`, which is refused immediately without DNS (no test uses a real database; integration tests stub `pool.query`). They also run with `--test-force-exit`, so a process with open handles still exits once its tests finish, and with `--test-timeout=30000`, so a test that genuinely waits fails by name instead of consuming the job. Locally this also stops the suite from reading the devcontainer's database.

- **Ctrl+S no longer reports a save the server never received, and a refused save no longer hangs the board or fakes a lost connection.** `save-scene` was fire-and-forget on both ends: the client emitted it and resolved `flushSave()` with `true` on the spot, so the "Diagrama guardado" toast fired before the frame reached the server, while four server-side paths returned in silence (socket not in the room, sender cannot edit, no scene id, and ADR-026's stale save) and left the badge on `Saving...` forever. A save that threw answered `room-error`, which the client treats as a failed connection, so one rejected write flipped the board into the connection-lost state — and since ADR-026 a stale or foreign `sceneId` surfaced that way on a perfectly connected board. `save-scene` now answers a Socket.IO acknowledgement on every path — `{ ok: true, sceneId }` once the write is committed, or `{ ok: false, reason }` with `not-in-room`, `forbidden`, `no-scene`, `stale` or `server-error` — sent before the interval snapshot and the Drive sync, which must not hold the save open. The shared `onEvent` wrapper forwards the ack callback when a client sends one, answers `invalid-payload` for a payload the schema rejects and `server-error` for a handler that throws, and answers at most once; handlers and clients that use no ack are untouched. The client emits with a 5 s timeout and reports `saved` only on `{ ok: true }`, so a refusal and a timeout both show `Error` and make `flushSave()` resolve `false` for the Ctrl+S toast and the leave-the-board guard. `scene-saved` stays as the compatibility path for a tab older than this change, and `room-error` is now emitted only by the room join handlers. The E2E test that drops every edit frame, presses Ctrl+S and asserts no saved toast is a real test again. See [ADR-028](docs/adr/028-save-acknowledgement.md).
- **Mermaid flowchart arrows are recognised with or without whitespace around them.** A `graph TD` whose body is `A-->B` imported nothing, and neither did any other unspaced arrow, labelled nodes included (`A[X]-->B`): the tokenizer looked for the next arrow with `search(/\s+(-{2,}|={2,}|-\.)/)`, which requires leading whitespace, so a line without it was pushed whole as one node token and rejected by `parseNodeDef`. The E2E fixme pinning this blamed unlabeled nodes; labels were never the variable. That search is now a character walk that stops at the first arrow outside any shape delimiter or quoted label, which also keeps `A[a--b]-->C` from splitting inside its own label. Node ids may contain hyphens (`order-service`), so a lone `-` stays part of the id while a run of two or more `-` or `=`, or `-.`, starts a link — the rule mermaid's own grammar applies (`A-B-->C` is `A-B --> C`; `A---B` is `A --- B`), checked case by case against mermaid 11's flowchart parser. Every edge style, chain and label form now parses the same spaced or unspaced.
- **Importing code that converts to nothing now reports it instead of silently adding nothing.** "Add to Canvas" closed the panel and left the board untouched whenever the conversion produced zero elements, which is exactly what the arrow bug above did. `convert-to-excalidraw.ts` now throws `EmptyDiagramError` when a conversion yields no elements, so both the Mermaid and the PlantUML path surface it — on import through the panel's error box, and for PlantUML already in the debounced preview, where it also keeps the import button disabled.
- **Navigating from one board to another now mounts a fresh editor.** `/board/A` → `/board/B` reuses the same route element, and `Board` never reset its state on the id change: A's editor stayed on screen under B's URL until B loaded, then the same `BoardEditor` instance took B's props while keeping A's active scene id and canvas (Excalidraw reads `initialData` only at mount), so an early edit went to room B tagged with A's scene — which the backend now rejects as "Save failed". A failed load also left its "Diagram not found" over the next board, and a late response for A could replace B. `Board` now tags each load with the id it was for, shows "Loading..." until the current id's result arrives, ignores responses for a previous id, and keys `BoardEditor` by diagram id.
- **Excalidraw and Mermaid are out of the entry bundle again: 2964 KB → 439 KB (841 → 125 KB gzip).** The `lazy()` around `ExcalidrawCanvas` was defeated by a static chain — `router.tsx` → `Board` → `BoardEditor` → `BoardSidebar` → `CodeImportPanel` → `convert-to-excalidraw.ts` (static `@excalidraw/excalidraw` and `@drawhaus/mermaid-to-excalidraw`) and `mermaid-renderer.ts` (static `mermaid`) — so every page, the login screen included, downloaded the whole editor before rendering. Those modules now `import()` their libraries on first use (`plantumlToElements` becomes async), and the router lazy-loads `Board`, `Share`, `Embed` and `Settings` behind a `Suspense` that shows the existing full-screen "Loading..." screen, now a shared `PageLoading` component. Excalidraw ships in its own chunk, fetched only when a canvas mounts or a conversion runs.
- **An open tab now survives a deploy when it opens a lazy page.** A deploy replaces the hashed assets, so a dashboard left open across one failed to load the now-lazy `Board` chunk, and "Try again" could not recover because `React.lazy` keeps the failed import. A `vite:preloadError` listener now reloads the page once to pick up the new build. A timestamp in `sessionStorage` blocks another reload for 10 seconds, so a chunk that is genuinely missing shows the error screen instead of reloading forever; if `sessionStorage` is unavailable there is no loop protection, so it never reloads.
- **A crash outside the board no longer leaves a blank page.** Only `/board/:id` had an error boundary; a render error on any other route unmounted the whole app. `AppRouter` is now wrapped in the shared `ErrorBoundary` with a new `AppErrorFallback` (message, "Try again", link to the dashboard), reset whenever the path changes so navigating away recovers. The shared boundary now reports what it catches to Sentry: an error caught by a boundary never reaches Sentry's global handlers, so without it the root boundary would have hidden every render crash from monitoring — which the board's boundary already did.
- **A socket reconnect now joins the room once, not twice.** `useSocketConnection` called `joinRoom()` from both the socket's `connect` handler and the manager's `reconnect` handler, but socket.io-client fires `connect` on every reconnection too, so each reconnect sent two `join-room` events and the server answered each with a `scene-from-db` that replaces the canvas. The manager `reconnect` handler is gone — `connect` already set the state and cleared the error. The test socket mock now replays a reconnect in the real client's order (`reconnect`, then `connect`), and a test pins exactly one join per reconnect for both members and guests.
- **API and MCP content updates no longer vanish once a board has been opened.** `PATCH /api/diagrams/:id` and `PATCH /v1/diagrams/:id` wrote `diagrams.elements`, while `GET` reads the diagram's first scene, which is created the first time the board is opened and is what realtime saves write. After that point every content PATCH answered 200 and was never seen again. That includes MCP `update_diagram` and the frontend's REST save fallback when the socket is down. Content now goes to the first scene (created if missing), with the row kept as a mirror, in one transaction; a title-only PATCH leaves the scene alone, and replace semantics are unchanged. Duplicating a diagram and resolving a share link (share and embed pages) read the row too, so they served content behind the board; both now read the scene. See [ADR-025](docs/adr/025-first-scene-single-write-path.md). Open boards are not yet told about API writes.
- **Restoring a snapshot now aborts when the pre-restore backup fails.** `RestoreSnapshotUseCase` caught and logged a failed backup, then overwrote the scene anyway. A restore during a snapshot-store failure therefore destroyed the current content with nothing to go back to. The error now propagates, the request fails, and the scene is left as it was. The use case also stops importing the infrastructure logger, one of the application→infrastructure imports.
- **The backend now shuts down gracefully on deploy.** `main.ts` handled neither SIGTERM nor SIGINT. The image runs `node dist/main.js` as PID 1, and the kernel drops signals PID 1 has no handler for. So every Kamal `docker stop` waited out Docker's default 10s (Kamal passes no `-t` when kamal-proxy fronts the app) and then SIGKILLed the process, cutting sockets, the Postgres pool, Redis and the backup cron mid-flight. On the first signal the backend now closes things in order: Socket.IO (which also closes the HTTP server once in-flight requests finish), the backup cron, the Postgres pool, and Redis (shared client plus the adapter's pub/sub pair). It exits 0 when done. A failing step is logged and the rest still run; an 8s hard timeout, under Docker's 10s, or a second signal forces exit 1.
- **`pg` pool now bounds connection attempts, unhanging CI.** `new Pool()` was created without `connectionTimeoutMillis`, so an unreachable database host never settles the connect promise and its handles keep the Node process alive. In CI the backend suite finishes its tests and then sits there: run #147 reported every test green and still burned the job's 20-minute timeout, killed with `Terminate orphan process: npm run test`. It is intermittent because it depends on how the runner's DNS fails — a fast `ENOTFOUND` is harmless, a hanging resolver is not, which is why neighbouring PRs passed the same step in 22 seconds. Now 1s under `NODE_ENV=test`, 10s otherwise; the same gap would hang a production request waiting for a connection.
- **Docker image builds restored — deploys had been broken since 2026-06-27.** Two independent faults, both invisible to CI because `ci.yml` builds no images; the Dockerfiles are only exercised by `build-push.yml` on a push to `production`. The last successful deploy was 2026-06-24 and the next attempt failed the same day `packages/tsconfig.base.json` landed (`570f097`).
  - Neither Dockerfile copied `packages/tsconfig.base.json`, which all four `packages/*/tsconfig.json` extend, so the first `tsc` in the builder died with `TS5083: Cannot read file '/app/packages/tsconfig.base.json'`. Both images are affected, not just the backend.
  - `apps/frontend/Dockerfile` ran `rm package-lock.json && npm install`, building the image from a dependency tree nobody had tested. Without the lockfile npm installs TypeScript 6.0.3 at the root to satisfy `@typescript-eslint@8.70`'s peer range (`>=4.8.4 <6.1.0`); `apps/*` keep their own nested 5.9.3, but `tsup` is hoisted to the root and resolves TypeScript from there, so the dts build failed with `TS5101: Option 'baseUrl' is deprecated`. Switched to `npm ci`; the npm/cli#4828 optional-deps bug that motivated the fresh install no longer reproduces on npm 11 / Node 24, and both images now build clean from scratch.

- **The MCP server is aligned on one zod, and `update_diagram` no longer reads a zod internal.** `packages/mcp` declared `zod@^3.24.4` while `@modelcontextprotocol/sdk@1.30.0` accepts `^3.25 || ^4.0` and resolved the hoisted `zod@4.6.2`, so the package built its schemas with a nested `zod@3.25.76` and handed them to an SDK running v4. `update-diagram.ts` derived the tool's input shape from `UpdateDiagramInput._def.schema.shape`, unwrapping the `ZodEffects` the "at least one field" refinement wraps around the object. `_def.schema` is a v3 internal and is gone in v4, so on the resolved SDK zod that access throws `Cannot read properties of undefined (reading 'shape')` — and it runs at registration time inside `registerAllTools`, which `main().catch()` turns into a fatal exit, taking down all six tools rather than one. The nested v3 install was the only thing keeping the server alive. `schemas.ts` now exports the base object as `UpdateDiagramFields` and applies the refinement on top, so the tool passes `UpdateDiagramFields.shape` like every other tool instead of reaching through internals, and the package declares `zod@^4.6.2`. The version split was also why `packages/*` was never type-checked: with two zod copies in the graph `tsc --noEmit` on `packages/mcp` exhausted a 1.4 GB heap, and it completes once the copies are unified. The root `typecheck` script now covers all four `packages/*` alongside the apps, and a new `tools.test.ts` registers every tool against a real `McpServer`, lists them through an in-memory SDK `Client`, and asserts `update_diagram` still rejects a call that changes nothing — restoring the `._def` access fails it.

- **Production reported version `0.0.0`.** `/api/version`, `/v1/health` and the webhook `User-Agent` read `npm_package_version`, which only npm sets, and the backend image starts `node dist/main.js` directly. The version now comes from the root `package.json`, which the image already copies; a config test boots the module without npm and fails on the old behaviour.

### Security

- **Anonymous clients can no longer open a socket** ([ADR-031](docs/adr/031-socket-handshake-auth.md)). There was no `io.use`: anyone who could reach `/socket.io/` got a connected socket, while `docs/ARCHITECTURE.md` described an auth middleware that did not exist. A handshake middleware now admits a connection only with a live session cookie for a user who is not disabled, or with an unexpired share token, which guests now send in Socket.IO's `auth` option instead of only after connecting. Anything else gets `connect_error` with `data.reason` `unauthenticated` (or `server-error` when the lookup fails). Socket.IO does not retry a refused socket, and the board shows why in es-MX rather than retrying: the session ended, the link is no longer valid, or access could not be verified. The handshake admits and nothing more: `join-room` and `join-room-guest` still resolve the credential and set the identity and room role, and the #157 membership checks are unchanged, so a socket admitted with a share link for one board gets nothing on another. A logout, an expired session or a revoked link did not close a board that was already open; its next reconnect was refused (closed on revoke since ADR-032). On the deploy that ships this, a signed-in tab reconnects normally, but a guest tab loaded before it has no token to send and is refused until the guest reloads; its badge says to reload.
- **Open sockets are now closed when their credential is revoked** ([ADR-032](docs/adr/032-close-sockets-on-revoke.md)). ADR-031 checked a credential only when a socket connected, so a board that was already open kept sending and receiving scene updates after the session or link behind it ended, for as long as the tab stayed open. Logout now closes the sockets of that session and leaves the same user's other tabs and devices connected. A password reset, an admin disabling or deleting the account, and the user deleting their own account close every socket of that user. Revoking a share link closes the sockets admitted with the link or that joined a board through it, and leaves the owner's signed-in socket and guests on other links connected. At the handshake each socket joins rooms named after its credential: a SHA-256 digest of the session or share token, never the token itself, because the Redis adapter sends room names to Redis. Each use case calls a new `accessRevoked` method on the `RealtimeNotifier` port after the credential is deleted, so a socket that reconnects in reply is refused. With the Redis adapter the close reaches every instance. The socket first receives `access-revoked` with a `reason`, and the board shows why in es-MX ("Tu sesión terminó…" or "Este enlace ya no es válido…") instead of "Reconnecting…". A socket layer that fails is logged and does not fail the logout or revoke. Expiry still closes nothing: an expired session or link keeps its open socket until the next reconnect, which is refused. The same is true for share links removed because their creator or their diagram was deleted.
- **Invalid socket payloads can no longer buy a log line each.** #157 answered a payload that fails its schema with a warning log and `event-error`, outside every per-socket limit, so one client could write the server's logs at the rate it could send frames. Rejected payloads now count against an `invalid` bucket of the existing per-socket limiter, 10 per second. Past it the rest of the window is dropped without `event-error` and without logging, except for one warning when the limit trips, so a flood still leaves a trace. The ack from ADR-028 is still answered `invalid-payload` for a dropped frame: it costs one packet per packet received and keeps a waiting client off its timeout. Valid events never count against the bucket. `docs/SOCKET_PROTOCOL.md` also claimed socket limits are off under `NODE_ENV=test`; they never were, and the doc now says so.
- **Text sanitization on the public API now runs in linear time.** `sanitizeElements` (applied to element `text` on `POST /v1/diagrams` and `PATCH /v1/diagrams/:id`) strips tags with a single bracket-matching scan. Its output is unchanged, and a test asserts that no tag survives sanitization.
- **Eleven of the twelve open Dependabot alerts closed by deduplicating `nanoid` and `lodash-es`.** All three packages were transitive and none could be reached by bumping a direct parent: `@excalidraw/excalidraw@0.18.1` and `@excalidraw/mermaid-to-excalidraw@2.2.2` are both the latest published releases and both pin `nanoid` to an exact version (`3.3.3` and `4.0.2`), and the vulnerable `lodash-es@4.17.21` copies are exact pins inside `chevrotain@11.0.3`, reached through `@mermaid-js/parser` → `langium@3.3.1`, whose own range is `~11.0.3`. Four scoped `overrides` entries therefore do the work: `nanoid` becomes `^3.3.19` under `@excalidraw/excalidraw` and `^5.1.16` under `@excalidraw/mermaid-to-excalidraw`, and `lodash-es` becomes `^4.18.1` tree-wide. The nanoid override is scoped rather than global on purpose — `postcss` needs the CommonJS 3.x line, and nanoid 5 is ESM-only, so a blanket override would have broken the Vite and Tailwind builds. The result removes four duplicate copies from the tree (`postcss` now shares the hoisted `nanoid@3.3.19`, and the three nested `lodash-es@4.17.21` copies under `chevrotain`, `@chevrotain/gast` and `@chevrotain/cst-dts-gen` collapse onto the `4.18.1` that `mermaid` and `chevrotain-allstar` already resolved to). Total frontend JavaScript moves by 18 bytes and the entry chunk is unchanged at 432.87 kB, because Vite was already tree-shaking and deduplicating these at bundle time. Worth recording alongside the fix: none of the eleven advisories was actually reachable here. The four `nanoid` ones all require attacker control of the `size` argument (non-integer, negative, or zero), and every call site in both packages passes either no argument or the literal `40`; the three `lodash-es` ones are in `_.template`, `_.unset` and `_.omit`, and the chevrotain family imports none of those three — it names only `includes`, `every`, `find`, `forEach`, `map`, `reduce` and similar core helpers. The versions were bumped anyway because the change is cheap, deduplicates the tree, and is safer than carrying eleven alerts whose triage has to be redone by hand every time the list is read.
- **The one remaining alert, `esbuild` (low, development-only), is left in place deliberately.** It is an arbitrary file read in esbuild's development server on Windows, fixed in `0.28.1`. The vulnerable `0.27.7` is pulled by `tsup@8.5.1` — the latest release, which pins `esbuild: ^0.27.0` — so clearing it would mean forcing `esbuild` outside its parent's declared range, which is the kind of override that fights the tree and has to be unwound later. Nothing in the repo invokes `esbuild --serve`; `tsup` uses the build API and Vite the transform API, and both the devcontainer and CI are Linux. It should be revisited when `tsup` ships support for `esbuild` 0.28.
- **Any signed-in user could read, and copy, any template by its id.** `GET /api/templates/:id` looked the template up with no access check, and `POST /api/templates/:id/use` copied the content of whatever template id it was given; #157 checked where the copy goes, not whether the caller may read the source. A pure policy in `domain/policies/template-policy.ts` now decides who may read a template: its creator, and, for a workspace template, any member of that workspace (any role, matching `GET /api/templates?workspaceId=`). `GetTemplate` and `UseTemplate` answer 404 to anyone else, so a template's existence stays hidden, and `UseTemplate` checks the source before creating anything. `UpdateTemplate`, `DeleteTemplate` and `TransferTemplateOwnership` still require the creator but now run the same check first, so a stranger gets 404 instead of a 403 that confirmed the id exists; a workspace member who is not the creator still gets 403. Deleting a workspace sets its templates' `workspace_id` to null, which leaves them to their creators alone. Built-in templates live in the frontend and are created as ordinary diagrams, so no database row depends on `is_built_in` for visibility.
- **Any signed-in user could create snapshots on any diagram.** `POST /api/diagrams/:id/snapshots` validated the id and the body but never checked whether the caller had access to the diagram. Knowing a board's UUID was enough to fill its 20 named-snapshot slots and broadcast `snapshot-created` to its room. The response carries no elements, so nothing leaked, but a stranger could flood a board's history. `CreateSnapshotUseCase` now has two entry points. `createManual` requires edit access, like restore, rename and delete: a stranger gets 404, so the board's existence stays hidden, and a viewer gets 403. `createAutomatic` accepts only the system triggers and keeps an optional actor, because the socket layer already gates those on room membership and `canEdit`, and a guest editor has no diagram role to check. The route's 429 branch is gone: manual snapshots were never deduplicated, so it could not fire.
- **A malformed socket event can no longer crash the backend.** Every socket handler destructured its payload in the parameter list, and socket.io runs listeners from `process.nextTick` with no process-level handler behind them, so a single `emit("cursor-move")` with no payload threw an uncaught `TypeError` and took the server down for every room; async handlers without their own `try/catch` (`request-viewport`, `disconnecting`) did the same through an unhandled rejection, and a `null` inside a `scene-delta` crashed the version check. All 16 client events now register through `onEvent(socket, event, schema, handler)`, which validates the payload with Zod before any handler logic and runs the handler inside a sync + async `try/catch`. An invalid payload is dropped and the sender gets a new `event-error` `{ event, message }` event — deliberately not `room-error`, which the frontend treats as a lost connection (see `docs/SOCKET_PROTOCOL.md`). Comment events now apply the same limits as their REST routes. Membership, rate-limit and `canEdit` checks are unchanged.
- **`save-scene` could overwrite a scene of any diagram (IDOR).** The handler checked `canEdit` for the room the client had joined, then persisted whatever `sceneId` the client sent, and the repository updated `WHERE id = $1` — so any editor of any board, including a guest holding an editor share link, could write elements into another diagram's scene by its id. `SaveSceneUseCase` now receives the room's diagram id, and `SceneRepository.updateSceneMerged(id, diagramId, …)` binds both in the `SELECT … FOR UPDATE` and the `UPDATE`; a foreign or unknown scene persists nothing and the sender gets the existing `room-error` "Save failed". The in-memory fake enforces the same binding. `comment-create` (socket and REST) accepted a `sceneId` from another diagram as well; `CreateCommentUseCase` now rejects it as not found. `scene-update` / `scene-delta` only use `sceneId` to pick a broadcast sub-room that is already namespaced by the joined `roomId`, so they need no binding.
- **Diagrams and templates could be placed in any workspace, and any workspace's templates listed.** `CreateDiagram`, `UseTemplate`, `CreateTemplate` and `ListTemplates.executeByWorkspace` passed the client's `workspaceId` / `folderId` straight to the repository: any signed-in user could drop a diagram or template into a workspace they don't belong to, where its members would see it, file it into a foreign folder, and read another workspace's templates, content included, through `GET /api/templates?workspaceId=`. The four use cases now check placement with a pure policy in `domain/policies/access-policy.ts` (the seed of a shared access-policy module): a workspace requires membership (any role, matching `CreateFolder` / `MoveDiagram`), personal content (`workspaceId` null) needs none, and a `folderId` must belong to the target workspace or, for personal content, to the user. Violations return `403`. `POST /v1/diagrams` goes through the same check with the API key's workspace, so a key whose owner has left the workspace can no longer create there.
- **Rate limits now apply per client, not per proxy.** Express had no `trust proxy`, and every request reaches the backend through cloudflared → kamal-proxy, so `req.ip` was kamal-proxy's address for everyone: the 5/min auth limiter and the 60/min API limiter behaved as site-wide buckets, and `log-api-request` recorded the same IP for every API call. The app now trusts exactly those two hops, and a test pins that an `X-Forwarded-For` entry a client prepends is ignored. With per-client keys in place, the three routes CodeQL flagged (`js/missing-rate-limiting`) for reaching the database before any limiter are covered: `/api/site/status` joins the general limiter, and `/health` and `/v1/health` get their own 120/min bucket, so a busy client can never starve kamal-proxy's healthcheck.

- **`qs` forced to 6.16.0 via `overrides`.** Both open advisories — GHSA-x5fp (array-limit bypass, `>=6.14.2 <=6.15.3`) and GHSA-4mjr (`isBuffer` DoS, `<6.16.0`) — are fixed only in 6.16.0, which `express@4.22.2`'s `~6.15.1` range cannot reach. `npm audit fix` "resolved" it by downgrading express to 4.22.1 and nesting `qs@6.14.2`, still inside both vulnerable ranges, so the override is the actual fix. 6.16.0's `parse` changes are limit-enforcement and `isBuffer` fixes with no default changes. `npm audit`: 14 → 12.

- **`normalizeText`'s actual ReDoS fixed** (`js/polynomial-redos`). #146 rewrote the `/\s{2,}/g` collapse in this function, but CodeQL's alert pointed at the chain's trailing `.replace(/^\n+|\n+$/g, "")` — an anchored alternation scanned globally, quadratic on input with many newlines. The chain now trims blank entries off the already-split line array, so no anchored regex runs over untrusted text. Behaviour is unchanged, verified across ten inputs and pinned with two more tests.
- **Three CodeQL regex findings fixed.** `sanitizeElements` used `/<[^>]*>/g` in a single pass: the ambiguous character class made it a polynomial-ReDoS target, and one pass is reversible — `<<a>script>alert(1)<</a>script>` came out as `script>alert(1)script>`, and merely tightening the class would have rebuilt a live `<script>`. It now uses `/<[^<>]*>/g` and repeats to a fixed point. `normalizeText` in `@drawhaus/helpers` collapsed whitespace with `/\s{2,}/g` (polynomial ReDoS) and now splits on `/\s+/`; one behaviour change, a lone tab is now collapsed to a space, which is what the function documents. `parseNodeContent` in the mindmap parser stripped regex anchors with `source.replace("^", "")`, which removes the _first_ caret in the string — for a pattern like `\w+[^,]+$` that is the negated class's caret, silently inverting it. Anchored replacements (`/^\^/`, `/\$$/`) are used instead; no current shape pattern was affected, so this one is preventive.
- **`@excalidraw/mermaid-to-excalidraw` upgraded 1.1.4 → 2.2.2**, collapsing two overlapping Dependabot PRs into one change. v1 depended on `mermaid@^10`, so the tree carried a second, older Mermaid copy (10.9.4) that pulled `dompurify@3.1.6`; v2 depends on `mermaid@^11.12.1`, which dedupes against the workspace's own 11.17.2 and removes both. `npm audit` drops from 16 to 14 findings (the `dompurify` and `mermaid` advisories are gone) and the install sheds 49 packages. Declared ranges bumped alongside: `mermaid` `^11.15.0` → `^11.16.1`, `dompurify` `^3.3.3` → `^3.4.13`. `parseMermaidToExcalidraw` keeps its signature in v2, so the fallback path in `packages/mermaid-to-excalidraw` needed no code change.
- **Admin use cases now self-authorize** (defense-in-depth). `AdminDeleteUserUseCase` / `AdminUpdateUserUseCase` load the actor and assert `role === "admin"` instead of trusting route middleware alone — a single missing route guard no longer escalates to user management.
- **Path params validated at the HTTP edge.** `validateParams` (UUID schema) extended from 3 route files to every id-bearing one (`comment`, `snapshot`, `tag`, `folder`, `template`, `api-key`, `share`, `workspace`); malformed ids previously only failed closed via a Postgres `22P02` catch. Opaque share/invite tokens are validated as non-empty strings, not forced to UUID.
- **Helmet defaults restored on the Express app** (CodeQL `js/insecure-helmet-configuration`). `contentSecurityPolicy` and `crossOriginEmbedderPolicy` were previously disabled; the JSON API + Redoc-stub static path do not require those opt-outs.
- **Drive ID validation tightened on `/api/drive` routes** (CodeQL `js/request-forgery`). `fileId` / `targetFolderId` / `folderId` now match `^[A-Za-z0-9_-]{10,128}$` via Zod before reaching the Google Drive `fetch` call, blocking path-traversal / special-char payloads.
- **Workflow permissions tightened** (CodeQL `actions/missing-workflow-permissions`). `ci.yml` and `quality.yml` now declare `permissions: contents: read` at workflow level; matches the existing convention in `build-push.yml` and `publish-mcp.yml`.

- **`HOST_IP` is read from a secret.** As a variable, Kamal and `ssh-keyscan` printed the server address in the Actions logs of a public repository; secrets are masked. Runs from before the change still show it until their logs expire or are deleted.

### Changed

- **The brand guide moves to `docs/branding/README.md`.** It sits next to the sources, generated assets and fonts it describes instead of beside a same-named folder, and gains an asset-usage table and a short guide to reusing the identity elsewhere. The logo exploration README now says which file is live: `proposals/looped-d.svg` is still read by the color-asset build.
- **Docker images are built on every PR that can change them.** A new `docker-build.yml` workflow builds the backend and frontend production targets without pushing, on PRs and master pushes touching `apps/`, `packages/`, the manifests or the lockfile. Until now the only image build ran on a push to `production`, so a broken Dockerfile surfaced at deploy time. Master pushes write the GitHub Actions layer cache and PRs read it.
- **The devcontainer can run the E2E suite and drops Docker-in-Docker.** `post-create.sh` waits for PostgreSQL, creates `drawhaus_e2e` if it is missing, and installs Chromium with its system libraries, all idempotent across rebuilds. PostgreSQL and Redis no longer publish host ports (`5432`, `6479`): the workspace reaches them over the compose network, and `forwardPorts` exposes PostgreSQL on a free local port. A fixed host port collides with any other project's container on the same machine, the likely reason the devcontainer's database was found not running. Docker-in-Docker was added so deploys could run from the container. Deploys run in CI now, and the local Kamal commands only read over SSH, so a privileged container no longer pays for itself; image builds moved to CI (above).
- **Ruby 4.0 for Kamal**, in the devcontainer and the deploy workflow. Ruby 3.2 reached end of life in April 2026. Kamal 2.12 installs on Ruby 4.0.6 with its native extensions (`ed25519`, `bcrypt_pbkdf`), and both deploy configs render.

- **React 19, TypeScript 7, zod 4 everywhere, c8 12.** React, React DOM and their types move together across the frontend and both diagram packages. Root `overrides` keep one React in the tree: `@excalidraw/excalidraw` 0.18.1 pins `@radix-ui/react-tabs` 1.0.2, whose peers stop at React 18, so a fresh resolution otherwise hoists React 18 beside Excalidraw while the app renders with 19. TypeScript follows the side-by-side setup from the 7.0 release: `tsc` is the native 7.0 compiler, while the `typescript` package is aliased to `@typescript/typescript6`, because typescript-eslint and tsup's declaration build need the programmatic API that 7.0 does not ship yet. TypeScript is declared once at the root instead of in every workspace. The backend's CommonJS output is byte-identical to the 5.9 build. Two 6.0 defaults needed config: `types` is now empty, so the frontend and MCP tsconfigs list `node`, and tsup's dts step injects a deprecated `baseUrl`, silenced with `ignoreDeprecations` in both tsup configs. `@drawhaus/helpers` joins the backend and MCP on zod 4, which leaves one zod major in the tree.

- **Devcontainer aligned with the other repos' conventions.** The post-create script is `post-create.sh`, named after the lifecycle hook that runs it, and the `postgres-client` feature is pinned to `:1` instead of following `latest`, so the Dependabot updates now watching the features cannot bring a new major in unasked. The lock keeps the same 1.2.0 digest under the new key.

- **Dependabot watches the devcontainer features.** `devcontainer-lock.json` pins each feature to a digest, and nothing proposed updates to it.

- **The image owner comes from the repository, not a literal `rodacato`.** Both Kamal configs name their image `<owner>/drawhaus-*` and log in to GHCR as that owner, from `GITHUB_REPOSITORY_OWNER` — set by GitHub Actions in CI, derived from the `origin` remote by `.devcontainer/kamal-env.sh` locally — so a fork deploys to its own registry, which is where its build jobs already pushed. The image name is lowercased, as GHCR requires; an empty owner stops Kamal before it renders.

- **The Docker Hub login is opt-in, and gone from CI.** In `ci.yml` it ran after "Initialize containers", the only point where a job pulls from Docker Hub (the Postgres and Redis services), so it authenticated nothing, and a fork without `DOCKERHUB_USERNAME` failed on it. The image builds in `build-push.yml`, which do pull `node` and `nginx` base images, keep it when `DOCKERHUB_USERNAME` is set and skip it otherwise, as the deploy jobs already did.

- **Security and conduct reports go through GitHub instead of `security@drawhaus.dev`.** Neither `drawhaus.dev` nor `drawhaus.app` publishes an MX or A record, so a report sent there most likely reached nobody. `SECURITY.md` now points at the repository's private vulnerability reporting, which is enabled, and `CODE_OF_CONDUCT.md` at the same private channel or GitHub's Report abuse.

- **Devcontainer: dead port forwards and a broken config copy removed.** `forwardPorts` drops 3000 (nothing in the project uses it) and 5432/6479, which forwarded the `workspace` container's own ports while Postgres and Redis listen in their sibling containers — the compose `ports` already publish those to the host. The two that remain, 4000 and 5173, get labels. `post-install.sh` no longer copies the gitignored `.claude/` into `~/.claude`: on a fresh clone it copied nothing, and where the folder existed it copied relative symlinks that no longer resolve from the home directory.

- **Public hostnames come from two required variables, `APP_HOST` and `API_HOST`.** The Kamal proxy hosts were hardcoded to the maintainer's domain, and five more variables had to agree with them by hand. Now `config/deploy.frontend.yml` and `config/deploy.backend.yml` take their proxy hosts from them and derive `FRONTEND_URL`, `VITE_API_URL`, `VITE_WS_URL` and both OAuth redirect URIs, so those five are no longer read from the `production` environment. Nothing defaults: an empty host would make kamal-proxy route every hostname, so the workflow stops before Kamal, the Kamal ERB refuses anything but a bare hostname, and the backend refuses to boot in production unless `FRONTEND_URL` is an absolute `http(s)` URL with a host (`"https://"` used to pass). The mail sender falls back to `noreply@` + that host instead of `noreply@drawhaus.app`; an explicit `FROM_EMAIL` still wins.

- **The deploy workflow no longer depends on an external shared action.** `build-push.yml` (now named "Deploy") runs the steps the shared `kamal-deploy` action ran — Ruby 3.2, `gem install kamal -v "~> 2.7"`, Buildx, the SSH agent, `known_hosts`, accessory boot for the backend and the Kamal command — directly, with the same pinned actions. The Docker Hub login stays skipped when `DOCKERHUB_USERNAME` is unset, as it was inside the action.

- **The quality workflow no longer depends on an external shared workflow.** `quality.yml` runs Semgrep, Trivy and Gitleaks as its own jobs, with the versions the shared workflow pinned (`semgrep/semgrep`, `trivy-action@v0.36.0`, `gitleaks-action@v3`) and still report-only, now behind one `SECURITY_BLOCKING` env. The Sonar job calls `sonarqube-scan-action@v8.2.0` directly and runs only on dispatch **and** when the `SONAR_HOST_URL` variable is set, so a fork without SonarQube skips it. It also builds `@drawhaus/mcp` before the suites, as `ci.yml` does.

- **Vite 7 → 8** (`vite`, `@vitejs/plugin-react` 5 → 6; frontend and both playgrounds). Vite 8 replaces esbuild/Rollup with Rolldown/Oxc for the production build and makes CommonJS default-import interop consistent between dev and build. The four CommonJS-only runtime dependencies the bundle default-imports (`socket.io-msgpack-parser`, `dagre`, `react`, `react-dom`) were checked by bundling a probe with each Vite version and running it: all resolve to the module object under both. With the Sentry plugin active, debug IDs land in all 162 JS chunks; 140 ship a valid sourcemap, and the 22 without one are 6 KB in total. Production build time drops from ~10.6 s to ~2.6 s, output 9.07 → 9.02 MB. Vite 8 also raises its default browser targets (Chrome/Edge 111, Firefox 114, Safari 16.4); no `build.target` is set here, so those now apply.

- **Vitest 4 → 5** (`vitest`, `@vitest/coverage-v8`, frontend only). No test or config changes were needed: none of v5's breaking patterns occur here (nested `vi.mock`/`vi.hoisted`, unawaited `resolves`/`rejects`, `toThrow("")`, removed `vitest/*` entry points), and 516/516 pass. Coverage matches master's CI artifact exactly — 118 files, 1812/3323 lines — so v5's stricter `include`/`exclude` matching left the hand-tuned denominator untouched. Vite stays on 7, which v5's peer range allows.

- **`node-cron` 3 → 4.** Closes the two `uuid` findings (`node-cron@3` depended on a vulnerable `uuid`). v4 ships its own types, so `@types/node-cron` is dropped and `ScheduledTask` becomes a named type import. `stopBackupScheduler` now calls `destroy()` instead of `stop()`: v4 keeps stopped tasks in a global registry, so every scheduler restart on a settings change would have left one behind. A new test checks that registry against real node-cron instead of a mock.

- **In-range dependency bumps.** `@sentry/node` / `@sentry/react` 10.74, `zod` 4.6.2 in the backend (`helpers` and `mcp` stay on zod 3), `resend` 6.27. `@sentry/bundler-plugins` moves to 10.74.0 alongside them: it pins `@sentry/core` exactly, and left at 10.73.0 it split the tree into eleven copies of `@sentry/core`. The root now declares `typescript: ~5.9.3` — a plain `npm update` re-resolves `@typescript-eslint`'s peer range (`<6.1.0`) to TypeScript 6.0.3 at the root, the condition that broke the frontend image's dts build fixed in #143.

- **`eslint-plugin-sonarjs` adopted and the easy backlog cleared.** The plugin rides `npm run lint` (SonarQube server stays the quality-gate source of truth) with firing rules parked at `off` and ratcheted on as their backlog is cleared. This pass re-enabled 11 rules across both workspaces: backend `prefer-regexp-exec`, `no-alphabetical-sort`, `deprecation` (Zod `ZodIssue` → `ZodError["issues"]`), `no-nested-template-literals`, `no-misleading-array-reverse`, `no-nested-conditional`; frontend `no-nested-conditional`, `no-all-duplicated-branches`, `no-duplicated-branches`, `no-trivial-assertions`, `no-nested-functions`. Still parked: backend `super-linear-regex` (real ReDoS hotspot — needs a careful fix) and frontend `prefer-specific-assertions` (18-finding backlog).
- **Raw SQL removed from the application layer** (Clean Architecture). `GetMetricsUseCase`, `InviteToWorkspaceUseCase`, `AcceptWorkspaceInviteUseCase`, and the `GET /workspaces/invite/:token` route handler queried Postgres directly; the SQL now lives behind two new ports — `MetricsRepository` and `WorkspaceInvitationRepository` (+ `Pg*` adapters) — fronted by a new `ResolveWorkspaceInviteUseCase`. Endpoint contract unchanged (`{ workspaceName, role, email }`; 404 used/not-found, 410 expired preserved).
- **OAuth and Drive HTTP extracted behind ports.** `GitHubAuthUseCase` / `GoogleAuthUseCase` no longer `fetch()` provider APIs directly — the HTTP moves to `GitHubOAuthProvider` / `GoogleOAuthProvider` adapters behind a new `OAuthProviderPort`; the four Drive use cases depend on a new `TokenRefresherPort` instead of the concrete refresher class. Use cases are now pure orchestration.
- **Use-case constructor deps made required.** Seven use cases had optional (`dep?:`) deps that could silently skip an auth/ownership check if unwired; all are now required and the dead `if (this.dep)` guards removed.
- **Package test suites now gate CI.** `ci.yml` runs `npm run test:packages` (helpers / mcp / plantuml / mermaid — ~500 tests) which previously ran only locally; the four packages now share a `packages/tsconfig.base.json`.
- **Frontend maintainability pass.** A `getErrorMessage` helper replaces 15 inline axios-error casts across 10 files; the `Diagram` type is sourced from a single `shared/DiagramTypes.ts` (was redefined inline in 5 files); `Settings.tsx` decomposed 450 → 233 lines into `ConnectedAccounts` / `DangerZone` / tab-config modules.
- **Backend `test:coverage` switched to `c8 --all`** (same approach as the frontend in v0.13 prep). The previous `node --experimental-test-coverage` only instrumented files imported by tests, so `lcov.info` listed 105 of 209 source files and reported 88% line coverage — a misleadingly high number. With `c8 --all`, lcov now lists all 187 source files (excluding `src/__tests__/**`, `src/migrations/**`, `src/domain/ports/**` interface-only files, and `*.d.ts`) and reports the honest ~20.7% line coverage. Adds `c8@^11.0.0` as a backend devDependency. SonarQube's previously reported 53.6% was likely averaging the two sets; expect Sonar to converge to the c8 number on the next workflow_dispatch.
- **Frontend tests now run with coverage in CI** and upload `lcov.info` as a 14-day artifact (`ci.yml`). Step swapped from `npm run test` to `npm run test:coverage --workspace=frontend`; the report is available for download from each run and sets up the eventual `drawhaus-frontend` Sonar project. The `test:coverage` script now uses `c8 --all` so untested files are reported as `0%` instead of being silently omitted — current frontend line coverage is ~0.85% across 130 source files (only `src/lib/` modules have tests).
- **CI Docker Hub login skipped for Dependabot PRs**. The `docker/login-action` step in `ci.yml` is now gated by `if: github.actor != 'dependabot[bot]'`. Dependabot lacks access to `secrets.DOCKERHUB_TOKEN`, so the unconditional login was failing the `Validate` job on every Dependabot PR and blocking dependency review.
- **Error monitoring migrated from Honeybadger to Sentry** ([ADR-023](docs/adr/023-sentry-error-monitoring.md)). Backend now uses `@sentry/node` (`Sentry.captureException` + `setupExpressErrorHandler`); frontend ships `@sentry/react` initialized at boot and `@sentry/vite-plugin` for source-map upload at build time. Both are gated by env vars and stay disabled when DSNs are absent.
- **Deploy env vars split into `vars` vs `secrets` in the GitHub `production` environment**. Repo-level secrets are now limited to `SSH_PRIVATE_KEY` and `DOCKERHUB_TOKEN`; everything else lives in the environment. Adds `SENTRY_*`, `VITE_SENTRY_*`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`.

- **Deploys ship only commits already on `master`.** The workflow, renamed `.github/workflows/deploy.yml`, starts each Kamal job by comparing the commit with `master` and stops unless it is identical or behind, so a Run workflow from an unmerged branch fails before Kamal starts. Promotion is `git push origin origin/master:production`, a fast-forward; a hotfix goes through a pull request to `master` like any change; the first `setup` runs from Run workflow instead of a local machine. The deploy runbook gains a table saying which production values are secrets and which are variables, and the README's deployment steps now point to it.

- **Each production image is built once, by `kamal deploy`.** The separate build-push jobs pushed `<sha>` and `latest`, and `kamal deploy` then rebuilt and pushed the same tags, so production already ran Kamal's build, which never received `GIT_COMMIT`; the backend config now passes it. Kamal is pinned to 2.12.0 instead of `~> 2.7`. Both configs drop `builder.context: .`, so Kamal builds from a clone of the commit instead of the working tree. The runbook's migration command pointed at a script that does not exist (migrations run on boot) and its backup command needed `tsx`, which the image does not install; both are corrected.

- **Kamal logs in to GHCR as `GITHUB_ACTOR`, requires `HOST_IP`, and every alias reuses the running container.** An unset `HOST_IP` used to render an empty host; it now stops rendering with the variable's name. `shell`, `db` and `redis` add `--reuse`, which runs `docker exec` in the running container instead of starting a new one, so they no longer need the registry token that only CI holds.

- **The devcontainer inherits the host's `gh` login and the repository identity.** Before every start, `initialize.sh` runs on the host and writes `.devcontainer/.host.env` (mode 600, gitignored) with `GH_TOKEN` and `GITHUB_REPOSITORY`, `GITHUB_REPOSITORY_OWNER` and `GITHUB_ACTOR` derived from `origin`; Compose hands it to the container, then `local.env` for `HOST_IP`, `APP_HOST` and `API_HOST`. `gh` no longer starts logged out after a rebuild, and the values reach every process, including non-interactive ones that never read a shell rc file. `kamal-env.sh` and the rc hook that sourced it are gone. `.devcontainer/README.md` documents what is inherited, what survives a rebuild, and which Kamal commands work from the container.

- **The release process moves to `RELEASING.md`.** A release is an annotated tag on a merged commit plus a GitHub Release built from its changelog section, and it no longer deploys: promoting `master` to `production` is a separate step in the deploy runbook. The old guide pushed `master --tags`, merged hotfix branches straight into `production`, and bumped three `package.json` files by hand; one `npm version` command now moves the root, backend and frontend together. The changelog's pending section is `## [Unreleased]`, per Keep a Changelog.

### Removed

- **The portable brand-kit exporter** (`site/export-brand-kit.mjs`, `site/verify-brand-kit.py`, `docs/branding/HANDOFF.template.md`). Nothing consumed the generated ZIP; the assets, fonts and tokens it bundled stay in `docs/branding/`, and its file-purpose index and integration notes now live in the brand guide.
- **`.notdefined.yml` and its `docs/screenshots/notdefined.png`.** Metadata for the maintainer's site, whose sync from repository files no longer exists; nothing else read either file.
- **`dompurify` and `@types/dompurify` dropped from `apps/frontend`.** Neither was imported anywhere in the frontend — the declared `^3.3.3` range mirrored what `mermaid` already depends on, and `@types/dompurify` is a deprecated stub (DOMPurify has shipped its own types since 3.2). Removing them changes nothing at runtime: `dompurify` stays at 3.4.15 in the tree via `mermaid@11.17.2` (`^3.3.3`), and `npm audit` is unchanged at 14 findings.
- `@honeybadger-io/js` dependency and the `HONEYBADGER_API_KEY` env var.

---

## v0.12.0 — Concurrent Editing & Redis Shared State (2026-03)

### Added

- **Concurrent multi-user editing** — multiple users can edit the same diagram simultaneously ([ADR-022](docs/adr/022-concurrent-editing-over-lock.md)). Replaces the single-editor global lock
- **Delta updates** — `scene-delta` socket event sends only changed/removed elements instead of full state (~80% payload reduction)
- **Server-side merge** — `save-scene` uses `SELECT ... FOR UPDATE` transactions to merge elements by version, preventing data loss on concurrent saves
- **Conflict toasts** — users are notified when their edits are overwritten or elements they were editing are deleted by another user
- **Orphan cleanup** — arrow bindings and group memberships are automatically cleaned up when referenced elements are deleted
- **Shared merge utilities** — `mergeElements`, `mergeDelta`, `diffElements` in `@drawhaus/helpers`, shared between frontend and backend
- **Raise hand signaling** — lightweight socket events for requesting attention during collaboration, not tied to editing
- **Redis shared state** — rate limiting, snapshot interval dedup now use Redis when `REDIS_URL` is available ([ADR-021](docs/adr/021-redis-shared-state.md))
- **Shared Redis client** — single `ioredis` instance reused across rate limiters and snapshot dedup to minimize connections
- **`rate-limit-redis`** — HTTP and API rate limiters automatically upgrade to Redis-backed store for cross-instance consistency
- **Security validation** — server rejects deltas that remove >50% of elements or have version jumps >100k

### Changed

- `EditLockOverlay` replaced by simplified `CollaborationBadge` (raise hand only)
- `useSaveManager` emits `scene-delta` instead of `scene-update` for incremental changes
- `SaveSceneUseCase` uses `updateSceneMerged` (PostgreSQL transaction) instead of direct overwrite
- View mode no longer depends on edit lock — all editors can edit simultaneously
- Snapshot interval tracking uses `SET NX EX` in Redis for cross-instance dedup, falls back to in-memory `Map`

### Removed

- `EditLockStore` — global lock replaced by concurrent editing with element-level merge
- Lock countdown timer, queue position UI, and "Pedir turno" CTA

---

## v0.11.0 — Public API, MCP Server & GitHub OAuth (2026-03)

### Added

- **GitHub OAuth** — sign up and log in with GitHub. Automatic account linking by email prevents duplicate accounts across Google, GitHub, and email/password
- **Connected Accounts** — Settings → Security now shows linked OAuth providers with Connect/Disconnect buttons. Cannot disconnect the last sign-in method
- **OAuth account linking** — `GET /api/auth/link/google`, `GET /api/auth/link/github` to link accounts from settings; `DELETE /api/auth/link/:provider` to unlink
- **API key management** — create, list, and revoke workspace-scoped API keys (`dhk_` prefix) from Settings → API Keys
- **Public API `/v1/`** — REST endpoints for diagrams (create, list, get, update, delete) authenticated via API keys
- **`/v1/health`** — unauthenticated health check endpoint for connectivity verification
- **Element sanitization** — HTML tag stripping on text fields to prevent stored XSS via API
- **`created_via` tracking** — diagrams record whether they were created via UI or API
- **SDK header requirement** — `X-Drawhaus-Client` header required for API requests (client identification)
- **API rate limiting** — 60 requests/minute per API key
- **Request logging** — API requests logged with method, path, status, and response time
- **OpenAPI 3.1 spec** — machine-readable API documentation at `docs/openapi.yaml`
- **Redocly integration** — `npm run docs:lint`, `docs:build`, `docs:preview` for API documentation
- **MCP server package** — `@drawhaus/mcp` enables AI tools (Claude Code, Cursor, VS Code) to create and manage diagrams via Model Context Protocol
- **5 MCP tools** — `create_diagram`, `list_diagrams`, `get_diagram`, `update_diagram`, `delete_diagram`
- **2 MCP resources** — `drawhaus://diagrams` (list) and `drawhaus://diagrams/{id}` (detail)
- **4 MCP prompts** — `db_schema_diagram`, `class_diagram`, `sequence_diagram`, `architecture_diagram` with Excalidraw generation instructions
- **Drawhaus HTTP client** — lightweight fetch-based client with automatic auth headers and human-readable error messages
- **Zod input validation** — all MCP tool inputs validated before API calls
- **Health check on startup** — MCP server verifies Drawhaus connectivity before exposing tools
- **`@drawhaus/helpers` package** — shared element builders, layout engine, validator, and curated spec for Excalidraw diagram generation
- **Element builders** — `createRect()`, `createText()`, `createArrow()`, `createLine()`, `createDiamond()`, `createEllipse()` with sensible defaults
- **Layout engine** — dagre-based automatic graph layout with configurable direction (TB/LR) and spacing
- **Arrow routing** — `clampToBoxBorder()` and `buildArrowPoints()` for intelligent edge routing
- **Element validator** — `validateElements()` with limits on coordinates, dimensions, element count, text length, and dangerous key rejection
- **Curated spec** — `getSpecForPrompt()` generates LLM-friendly Excalidraw element documentation with per-diagram-type recommended styles
- **Diagram styles** — predefined color palettes for DB schema, class, sequence, and architecture diagrams
- **MCP `validate_elements` tool** — pre-validate elements before creating diagrams, with actionable error messages
- **MCP prompt improvements** — prompts now include full curated spec with field docs, examples, and recommended styles
- **Defense in depth** — element validation in MCP (client-side) and backend `/v1/` routes (server-side)

- **"Created via" badge** — diagrams created via API or MCP show a subtle badge in the dashboard card and board editor title bar
- **MCP origin tracking** — diagrams created via MCP server are now tracked as `created_via: "mcp"` (distinct from generic API)
- **API metrics in admin dashboard** — new cards showing diagrams created via API/MCP and API request count (last 24h)
- **MCP setup guide** — comprehensive user guide at `docs/guides/mcp-setup.md` covering all supported AI tools, example workflows, and troubleshooting
- **Custom Mermaid converter in frontend** — frontend now uses `@drawhaus/mermaid-to-excalidraw` with custom converters for flowchart, sequence, class, state, ER, and mindmap diagrams

### Changed

- **Frontend PlantUML converter** — layout engine and arrow routing now imported from `@drawhaus/helpers` shared package
- **MCP `create_diagram` / `update_diagram`** — validate elements before sending to API, return descriptive errors

---

## v0.10.0 — Snapshots, Editor Lock & Single-Scene (2026-03)

### Added

- **Persistent snapshot system** — auto-triggered snapshots (on save, on join, periodically) with full REST API for listing, creating, restoring, renaming, and deleting snapshots
- **Snapshot panel UI** — sidebar panel to browse, preview, restore, and rename snapshots with offline recovery support
- **Snapshot preview modal** — visual preview with restore and rename actions directly from the modal
- **Snapshot count badge** — dashboard diagram cards show named snapshot count; "Open as new diagram" action from snapshots
- **Real-time snapshot sync** — broadcast `snapshot-created` events to keep the snapshot panel in sync across users; notify active users when a snapshot is restored
- **Editor lock system** — single-writer collaborative editing with lock acquisition, release on inactivity, and automatic reassignment on disconnect
- **Canvas settings panel** — grid toggle and background color controls with separated canvas preferences from shared appState
- **Object snapping** — enabled Excalidraw snapping for better element alignment
- **Move-to-workspace** — duplicate diagrams preserve workspace; move diagrams between workspaces
- **Database migrations** — adopted `node-pg-migrate` for versioned, repeatable database migrations
- **Gitleaks pre-commit hook** — prevents accidental secret commits

### Improved

- **Collaboration stability** — stabilized follow mode, reduced jank, locked viewport/editing while following
- **Canvas data loading** — server data prioritized over stale localStorage cache; first scene data loaded in initial API response to prevent visual jump
- **Collaboration merge** — preserved element order during real-time merge
- **Socket reconnection** — automatic reconnection with room re-join on recovery; grace period for reconnection added

### Removed

- **Multi-scene support** — removed scene tabs, multi-scene API endpoints, and related UI in favor of single-scene diagrams

### Fixed

- **Edit lock UX** — canvas starts in view-only mode until lock is confirmed; pan/zoom allowed when another user holds the lock; hidden redundant "Tienes el control" bubble for self lock; guarded socket callbacks against React Strict Mode cleanup
- **Snapshot noise** — content hash deduplication, cross-trigger dedup, 5-minute grace period before offline snapshots
- **Preview modal** — prevented preview modal from closing the sidebar on restore
- **Setup flow** — fixed setup-lock cache bug and added UUID parameter validation
- **CI** — fixed lint errors and e2e backend startup failure

---

## v0.9.0 — Templates, Diagram as Code & Self-Hosted Frontend (2026-03)

### Added

- **Self-hosted frontend deployment** — frontend deploys as a Kamal service (nginx container) alongside the backend on the same server, removing the dependency on Cloudflare Pages. Both services deploy sequentially via GitHub Actions with the backend health check as a gate
- **Frontend production Dockerfile** — multi-stage build with nginx serving the SPA, gzip compression, and immutable cache headers for Vite hashed assets
- **PlantUML class diagram import** — parse PlantUML class diagrams and convert to editable Excalidraw elements on the canvas
- **Diagram as Code — Mermaid Live Import** — "Import from Code" panel in the board sidebar. Paste Mermaid code, see a live SVG preview, and add editable Excalidraw elements to the canvas. Supports flowcharts, sequence diagrams, class diagrams, and all Mermaid diagram types
- **Template system** — create new diagrams from built-in or custom templates
- **7 built-in developer templates**: System Architecture, ER Diagram, Sequence Diagram, Sprint Retro Board, ADR Visual, API Flow, User Flow
- **Custom templates** — save any diagram as a reusable template from the board sidebar
- **Template Picker modal** — replaces blank "New Diagram" flow with categorized template selection (Architecture, Database, Agile, Process)
- **Template API** — full CRUD for custom templates plus `POST /api/templates/:id/use` to create diagrams from templates
- **Usage tracking** — templates track how many times they've been used
- **My Templates dashboard view** — dedicated "My Templates" nav item in dashboard sidebar with grid of template cards (thumbnail, category badge, scope label, usage count, inline rename, delete, use)
- **Workspace template sharing** — "Share with [Workspace Name]" checkbox when saving templates; scope badge shows workspace name in My Templates view
- **Workspace ownership transfer** — owners can transfer workspace ownership to any admin member, with optional bulk transfer of diagrams and templates
- **Diagram ownership transfer** — bulk transfer diagram ownership to another workspace member via `POST /api/diagrams/transfer-ownership`
- **Template ownership transfer** — bulk transfer template ownership to another workspace member via `POST /api/templates/transfer-ownership`
- **Delete account guard** — users who own shared workspaces must transfer ownership before deleting their account (409 Conflict with workspace list)
- **Transfer Ownership UI** — new section in Workspace Settings with admin selector, resource transfer checkbox, and confirmation flow
- **Reusable SidebarDrawer** — extracted inline drawer component with outside-click/Escape handling and dynamic width per panel type
- **Sidebar UX redesign** — buttons reorganized into semantic groups (Create & Import, View & Collaborate, Save, Navigation)
- **Docker-in-Docker devcontainer feature** — enables running Kamal deploy commands from the devcontainer

### Improved

- **Landing page redesign** — stacked screenshots showing code import + template picker in the Developer section; realistic screenshots with populated dashboards and thumbnails
- **Marketing screenshots** — automated Playwright script generates 7 screenshots (hero, dashboard, admin, code-import, templates, share, collab) with demo data, fake cursors, and proper auth contexts
- **Excalidraw UI cleanup** — hidden redundant canvas actions (library, export, save-as-image, load scene, save-to-file)

### Fixed

- **Cookie `sameSite` policy** — production cookies now use `sameSite: "lax"` (more secure) for same-origin deployments; `"none"` is only used when `COOKIE_DOMAIN` is set (cross-subdomain setups)
- **SceneTabBar restored** — floating tab bar for scene switching was accidentally removed in a prior refactor; now back at bottom-left of canvas
- **Template listing bug** — `findByCreator()` excluded workspace-associated templates due to `AND workspace_id IS NULL` filter; templates now visible regardless of workspace association
- **TypeScript build errors** — resolved type errors for Docker production builds

---

## v0.8.0 — Security, Testing & Architecture (2026-03)

### Added

- **Maintenance mode** for site-wide access control during deployments
- **Security headers** via Helmet (X-Frame-Options, HSTS, X-Content-Type-Options, CSP)
- **Rate limiting** on auth endpoints (5 req/min) and general API (20 req/min) via `express-rate-limit`
- **Setup lock** middleware — redirects all routes to `/setup` until initial admin is created
- **3-step setup wizard** with progress bar: admin account → instance config → integrations (optional)
- **Setup banner** on dashboard when optional setup steps are skipped
- **Integration secrets in DB** — Google OAuth and Resend keys stored encrypted (AES-256-GCM), editable from admin UI
- **Structured audit logger** for security-sensitive operations (login, role changes, deletions)
- **React Error Boundary** around BoardEditor to catch rendering crashes gracefully
- **Improved `/health` endpoint** — verifies DB connection, reports app version and uptime
- **`GET /api/version`** — returns version, commit hash, and deploy date
- **Automated database backups** via `node-cron` with schedule, retention, and enable/disable configurable from admin panel and setup wizard
- **On-demand backup/restore CLI** — `npm run db:backup` and `npm run db:restore` commands
- **Admin backup API** — `GET /api/admin/backups` and `POST /api/admin/backups/trigger`
- **Redis adapter** for Socket.IO horizontal scaling across multiple containers
- **`withTransaction` helper** for atomic multi-step DB operations (e.g. workspace creation)
- **Comprehensive Playwright E2E suite** — 5-phase rollout: permission boundaries, CRUD, sharing, auth flows, visual regression
- **Smoke tests** covering critical user flows (health, login, create diagram, share, search, admin, setup)
- **LICENSE**, **CONTRIBUTING**, and **SECURITY** documentation files

### Improved

- **Backend architecture**: extracted composition root into separate repositories, services, and use-cases modules
- **Validation**: extracted `validate()` middleware, deduplicated Zod schema parsing across 11 route files
- **Authorization**: extracted `requireAccess` helpers, deduplicated permission checks across 21 use cases
- **Frontend hooks**: split `useCollaboration` into `useSocketConnection`, `useSaveManager`, `usePresence`, `useSceneManager`
- **Frontend components**: split large components and extracted shared types into dedicated modules
- **Frontend hooks directory**: consolidated all hooks into single `lib/hooks/` directory
- **Axios layer**: added response interceptor, removed 59 manual `.then(r => r.data)` calls
- First user registration auto-completes setup (`setup_completed = true`)
- Rate limiting disabled in test environment to prevent flaky e2e tests
- Raised Express JSON body limit to 5 MB for large diagram imports
- E2E test isolation: unique test users per domain to eliminate flakiness

### Fixed

- **Security**: Drive GraphQL injection, folder authorization bypass, cookie deduplication
- Stabilized e2e tests and hardened setup flow
- Resolved e2e test timing issues and improved test resilience

### Environment Variables (new)

- `ENCRYPTION_KEY` — 32-byte hex key for encrypting integration secrets
- `REDIS_URL` — Redis connection string for Socket.IO scaling
- `BACKUP_PATH` — Backup storage directory (default: `/data/backups`)
- `BACKUP_ENABLED`, `BACKUP_CRON`, `BACKUP_RETENTION_DAYS` moved to admin panel (Settings → Database Backups) with env var fallback

---

## v0.7.0 — Workspaces, Drive & Dashboard Overhaul (2026-03)

### Added

- **Google Drive integration**: OAuth scope upgrade, export/import diagrams to/from Drive, auto-backup on save, integrations tab with sync badge
- **Google OAuth login** with account linking
- **Multi-tenant workspaces**: personal workspace per user, workspace CRUD (name, description, color, icon), roles (admin/editor/viewer), member invites with email accept flow
- **Workspace-scoped folders and diagrams** with `findAccessRole` access control (owner > diagram member > workspace member)
- **Dashboard sidebar**: workspace switcher with settings cog, workspace settings page (identity, members, danger zone)
- **Admin-configurable limits**: max 5 workspaces/user, max 5 members/workspace
- **Dashboard UX overhaul**: Recent as default landing view, cross-workspace Recent/Starred views, workspace-scoped toolbar (New Diagram, New Folder, Import, Drive, grid/list toggle)
- **Folder sections**: folders rendered as content sections sorted alphabetically, per-folder diagram creation, "Uncategorized" section, folder deletion with non-empty guard
- **Category tags**: full CRUD API + assign/unassign to diagrams
- **Account deletion** with password confirmation and cascade
- **Comment reactions** (likes) with toggle
- **Board collapsible sidebar**: slim icon bar + expandable panels
- **Admin delete user** with confirmation modal
- **Embeddable link support** for diagrams
- **Toast notification system**: `useToast()` hook with success, error, and info variants
- **Confirm dialog system**: `useConfirm()` hook with promise-based API and danger variant
- **Production migration script** for existing data normalization to workspaces
- **Style guide**: documented Toast, ConfirmDialog, Drawer, Theme Toggle, Color Picker, Connection Badges with categorized TOC

### Improved

- Replaced all `window.confirm()` and `window.alert()` with polished UI dialogs
- Success/error feedback on all destructive actions across Dashboard, WorkspaceSettings, and AdminUsers
- Refactored Dashboard.tsx into reusable components: DashboardSidebar, WorkspaceToolbar, WorkspaceView, GeneralView, FolderSection, DiagramGrid, NewDiagramCard
- Removed "All Diagrams" nav — Recent/Starred are now read-only global views
- Moved Invite User button from admin overview to users page
- Added `.env.example` and wired docker-compose to use `.env`

### Fixed

- Google OAuth secrets missing from Kamal deploy config
- Unhandled errors not reported to Honeybadger from async route handlers
- ESLint errors and warnings cleanup
- Workspace SQL bug in dashboard queries

---

## v0.6.0 — Design Stitch & Polish (2026-03)

### Added

- Dark/light theme toggle with persistent ThemeContext
- Full UI redesign for auth pages, settings, admin panel, dashboard, and board toolbar
- Landing page: hero section, features grid, CTA, footer with branding
- Dashboard: starred diagrams, grid/list view toggle, recent sidebar, diagram duplicate, inline rename
- Share modal: role selector, expiration (days), copy link, revoke individual/all links
- Comments: tab filtering (Open/Resolved/All), threaded replies, resolve/unresolve workflow, scene-scoped
- Guest join: enhanced design with session preview, live badge, role indicator, branding footer
- Admin: invite user flow with Resend email, metric cards with decorative shapes, toggle switches
- Forgot password flow: reset token generation, email via Resend, `/forgot-password` and `/reset-password/:token` routes
- Privacy and Terms pages with footer links
- Board toolbar: 2-row layout, icon buttons, inline title editing
- Bauhaus-inspired branding: logo, brand guide, design tokens, favicon
- Tags backend: CRUD API, assign/unassign to diagrams
- First-time `/setup` page for admin user creation
- Honeybadger error monitoring integration

### Improved

- WebSocket performance: msgpack binary encoding, adaptive throttle, compression
- Frontend audit: extracted components, deduplicated code, optimized renders
- Share links: enforced max 20 per diagram, removed invalid commenter role
- Sidebar: consolidated admin link into settings, added logout button

### Fixed

- Scene switching content loss and cross-scene save race condition
- Auth redirect loop and user data unwrapping
- DB migration order for scene_id indexes
- Kamal deploy: SSH user, Resend env vars, batch mode

---

## v0.5.0 — Vite Migration (2026-02)

### Added

- Vite + React Router SPA replacing Next.js
- Axios API layer with typed endpoint modules and 401 interceptor
- Backend CORS support with cross-origin cookie handling
- Cloudflare Pages SPA redirect for client-side routing
- `COOKIE_DOMAIN` env var for subdomain cookie sharing

### Removed

- Next.js and all related dependencies (`next`, `eslint-config-next`)
- Next.js App Router directory (`frontend/app/`)
- Frontend Docker production stage (now static-hosted)

---

## v0.4.0 — Team Experience (2026-02)

### Added

- Folders: flat folder structure with sidebar navigation
- Full-text search on diagram titles
- Multi-scene support: tab bar, per-scene collaboration, scene switching
- Auto-generated diagram thumbnails on save
- Comments backend: threads, replies, resolve, real-time via Socket.IO
- Comments UI: panel, element indicators, real-time updates

### Fixed

- Scene switching loses content and cross-scene save race condition

---

## v0.3.0 — Table Stakes (2026-01)

### Added

- Export to PNG/SVG via Excalidraw APIs
- Import `.excalidraw` JSON files
- Read-only embed links (`/embed/:token`)
- Structured logging with pino and request ID propagation
- User settings: profile editing (name, email), password change
- Admin panel: metrics cards, user table with disable/enable, registration toggle
- Brand guide with logo assets, colors, and favicon

---

## v0.2.0 — Collaboration & Deployment (2026-01)

### Added

- Real-time collaboration via Socket.IO with room lifecycle
- Live presence: cursors, user list, viewport follow
- Share links with roles (editor/viewer) and expiration
- Guest access via share tokens with name persistence
- Follow mode and floating toolbar
- Permission enforcement on sockets and API routes
- Production deployment via Kamal + Cloudflare Tunnel
- Clean Architecture refactor (backend)
- DevContainer setup with PostgreSQL

### Fixed

- Element-level merge to prevent rollbacks
- Guest scene loading and appState sync issues

---

## v0.1.0 — MVP (2025-12)

### Added

- Full Excalidraw editor integration
- Auth: register, login, logout with cookie sessions
- Diagram CRUD with JSONB storage and access control
- Auto-save on canvas changes
- Protected dashboard and board pages
- Monorepo structure (frontend + backend workspaces)
- GitHub Actions CI pipeline
- Docker Compose local dev stack
