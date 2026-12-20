import { forwardRef, lazy } from "react";
import { SignLanguageCIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import "./sign-toggle.css";

/** The panel, MediaPipe and the classifier load only when someone opens sign input. */
export const SignPanel = lazy(() => import("./SignPanel"));

interface Props {
  open: boolean;
  onToggle: () => void;
}

export const SignButton = forwardRef<HTMLButtonElement, Props>(function SignButton({ open, onToggle }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className="sign-toggle"
      aria-expanded={open}
      aria-controls="sign-panel"
      aria-label="Sign to type, using Indian Sign Language and your camera"
      title="Sign to type (Indian Sign Language)"
      onClick={onToggle}
    >
      <HugeiconsIcon icon={SignLanguageCIcon} size={22} strokeWidth={1.8} />
    </button>
  );
});
