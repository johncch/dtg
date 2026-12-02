import * as DropdownMenu from "@radix-ui/react-dropdown-menu";

const REPO = "https://github.com/johncch/dtg";

const PROBLEM_BODY = `**What happened**


**What you expected**


If it's about your colors, attaching your definition helps: Export → dtg Definition.
`;

const IDEA_BODY = `**What you'd like to do**


**Why**

`;

function newIssueUrl(body: string): string {
  const context = `\n---\ndtg ${__DTG_VERSION__} · ${window.location.pathname}\n`;
  return `${REPO}/issues/new?body=${encodeURIComponent(body + context)}`;
}

export function GitHubMenu() {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" className="nav-add" aria-label="Feedback and GitHub" title="Feedback and GitHub">
          <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
          </svg>
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="editor-menu" align="end" sideOffset={4}>
          <DropdownMenu.Item className="editor-menu-item" asChild>
            <a href={newIssueUrl(PROBLEM_BODY)} target="_blank" rel="noreferrer">
              Report a problem
            </a>
          </DropdownMenu.Item>
          <DropdownMenu.Item className="editor-menu-item" asChild>
            <a href={newIssueUrl(IDEA_BODY)} target="_blank" rel="noreferrer">
              Suggest an idea
            </a>
          </DropdownMenu.Item>
          <DropdownMenu.Item className="editor-menu-item" asChild>
            <a href={REPO} target="_blank" rel="noreferrer">
              View on GitHub
            </a>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
