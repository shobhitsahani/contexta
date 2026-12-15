import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui-context", () => ({
  useUi: () => ({ openSettings: vi.fn() }),
}));

vi.mock("@/components/dialogs/prompt-skill-dialogs", () => ({
  PromptVariableDialog: () => null,
}));

vi.mock("@/lib/api", () => ({
  voiceApi: {
    getToken: vi.fn(),
    recordUsage: vi.fn(),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    info: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
  },
}));

import { Composer } from "./composer";

function setTextareaValue(textarea: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    "value",
  )?.set;
  if (!setter) throw new Error("Missing HTMLTextAreaElement value setter");
  setter.call(textarea, value);
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("Composer", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
  });

  const baseProps = () => ({
    onSend: vi.fn(),
    onStop: vi.fn(),
    onFilesSelected: vi.fn(),
    onRetryFile: vi.fn(),
    onRemoveFile: vi.fn(),
    files: [],
    streaming: false,
    hasReadyDocument: false,
    webSearchEnabled: false,
  });

  it("enables Send and invokes onSend on click and Enter when hasReadyDocument and webSearchEnabled are false", async () => {
    const props = baseProps();
    await act(async () => {
      root.render(React.createElement(Composer, props));
    });

    const textarea = container.querySelector(
      "#composer-input",
    ) as HTMLTextAreaElement;
    const sendButton = container.querySelector(
      'button[aria-label="Send message"]',
    ) as HTMLButtonElement;
    const hint = container.querySelector("#composer-hint");

    expect(textarea.disabled).toBe(false);
    expect(sendButton.disabled).toBe(true);
    expect(hint?.textContent).toContain(
      "Attach a PDF, DOCX, or TXT anytime, or ask a question now.",
    );

    await act(async () => {
      setTextareaValue(textarea, "  Hello Contexta  ");
    });

    expect(sendButton.disabled).toBe(false);

    await act(async () => {
      sendButton.click();
    });

    expect(props.onSend).toHaveBeenCalledTimes(1);
    expect(props.onSend).toHaveBeenCalledWith("Hello Contexta");
    expect(textarea.value).toBe("");
    expect(sendButton.disabled).toBe(true);

    await act(async () => {
      setTextareaValue(textarea, "  Follow-up via Enter  ");
    });

    await act(async () => {
      textarea.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    expect(props.onSend).toHaveBeenCalledTimes(2);
    expect(props.onSend).toHaveBeenLastCalledWith("Follow-up via Enter");
  });

  it("keeps Send disabled for blank/whitespace input", async () => {
    const props = baseProps();
    await act(async () => {
      root.render(React.createElement(Composer, props));
    });

    const textarea = container.querySelector(
      "#composer-input",
    ) as HTMLTextAreaElement;
    const sendButton = container.querySelector(
      'button[aria-label="Send message"]',
    ) as HTMLButtonElement;

    expect(sendButton.disabled).toBe(true);

    await act(async () => {
      setTextareaValue(textarea, "   \n\t  ");
    });

    expect(sendButton.disabled).toBe(true);

    await act(async () => {
      textarea.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    expect(props.onSend).not.toHaveBeenCalled();
  });

  it("keeps Send disabled when disabled=true or blockedReason is set", async () => {
    const props = { ...baseProps(), hasReadyDocument: true };
    await act(async () => {
      root.render(React.createElement(Composer, props));
    });

    const textarea = container.querySelector(
      "#composer-input",
    ) as HTMLTextAreaElement;
    await act(async () => {
      setTextareaValue(textarea, "Question");
    });

    await act(async () => {
      root.render(React.createElement(Composer, { ...props, disabled: true }));
    });
    let sendButton = container.querySelector(
      'button[aria-label="Send message"]',
    ) as HTMLButtonElement;
    expect(textarea.disabled).toBe(true);
    expect(sendButton.disabled).toBe(true);

    await act(async () => {
      root.render(
        React.createElement(Composer, {
          ...props,
          disabled: false,
          blockedReason: "Add your own key to continue.",
        }),
      );
    });
    sendButton = container.querySelector(
      'button[aria-label="Send message"]',
    ) as HTMLButtonElement;
    expect(textarea.disabled).toBe(true);
    expect(sendButton.disabled).toBe(true);
  });

  it("replaces Send with Stop and does not send when streaming=true", async () => {
    const props = { ...baseProps(), streaming: false };
    await act(async () => {
      root.render(React.createElement(Composer, props));
    });

    const textarea = container.querySelector(
      "#composer-input",
    ) as HTMLTextAreaElement;
    await act(async () => {
      setTextareaValue(textarea, "Question while streaming");
    });

    await act(async () => {
      root.render(React.createElement(Composer, { ...props, streaming: true }));
    });

    expect(
      container.querySelector('button[aria-label="Send message"]'),
    ).toBeNull();
    expect(
      container.querySelector('button[aria-label="Stop answering"]'),
    ).not.toBeNull();

    await act(async () => {
      textarea.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    expect(props.onSend).not.toHaveBeenCalled();
  });
});
