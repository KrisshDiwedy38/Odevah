import { useEffect, useRef, useState, type ReactNode } from "react";
import { LOADING } from "../config";
import { LoadingScreen, type Moment } from "../ui/screens/LoadingScreen";

interface Props {
  header: ReactNode;
  moment: Moment;
  isDone: boolean; // has to come from the real thing finishing, never a timer
  onNext: () => void;
  onRetry: () => void;
  onBack: () => void;
}

// Sits between an action and the page after it. Quick actions skip it
// completely, and slow ones offer a way out.
export function LoadingGate({ header, moment, isDone, onNext, onRetry, onBack }: Props) {
  const [isVisible, setIsVisible] = useState(false);
  const [isSlow, setIsSlow] = useState(false);
  const [attempt, setAttempt] = useState(1);
  const onNextRef = useRef(onNext);
  useEffect(() => {
    onNextRef.current = onNext;
  });

  useEffect(() => {
    const show = setTimeout(() => setIsVisible(true), LOADING.showAfterMs);
    return () => clearTimeout(show);
  }, []);

  useEffect(() => {
    const slow = setTimeout(() => setIsSlow(true), LOADING.slowAfterMs);
    return () => clearTimeout(slow);
  }, [attempt]);

  useEffect(() => {
    if (!isDone) return;
    const leave = setTimeout(() => onNextRef.current(), isVisible ? LOADING.successMs : 0);
    return () => clearTimeout(leave);
    // Only when it finishes. If the screen isn't up by then, it never needs to be.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDone]);

  if (!isVisible) return null;
  return (
    <LoadingScreen
      header={header}
      moment={moment}
      stage={isDone ? "success" : isSlow ? "slow" : "waiting"}
      onRetry={() => {
        setIsSlow(false);
        setAttempt((n) => n + 1);
        onRetry();
      }}
      onBack={onBack}
    />
  );
}
