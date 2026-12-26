import { useCallback, useState } from "react";

import type { IChatMessage } from "./chat-message";

/** К чему относится набираемый текст. */
export type ComposerTarget =
  | { type: "new" }
  | { type: "reply"; message: IChatMessage }
  | { type: "edit"; message: IChatMessage };

const NEW: ComposerTarget = { type: "new" };

export interface IComposer {
  text: string;
  target: ComposerTarget;
  setText: (text: string) => void;
  reply: (message: IChatMessage) => void;
  edit: (message: IChatMessage) => void;
  cancel: () => void;
  submit: () => void;
}

/** Черновик: новое сообщение, ответ или правка прежнего. */
export const useComposer = (
  onSubmit: (text: string, target: ComposerTarget) => void,
): IComposer => {
  const [text, setText] = useState("");
  const [target, setTarget] = useState<ComposerTarget>(NEW);

  const reply = useCallback(
    (message: IChatMessage) => setTarget({ type: "reply", message }),
    [],
  );
  const edit = useCallback((message: IChatMessage) => {
    setTarget({ type: "edit", message });
    setText(message.text);
  }, []);
  const cancel = useCallback(() => {
    setTarget(NEW);
    setText("");
  }, []);
  const submit = useCallback(() => {
    const trimmed = text.trim();

    if (!trimmed) return;
    onSubmit(trimmed, target);
    cancel();
  }, [text, target, onSubmit, cancel]);

  return { text, target, setText, reply, edit, cancel, submit };
};
