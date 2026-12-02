import { useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { motion } from '../theme/tokens';

/** RN 0.88 removed InteractionManager; expo-router's stack reports the real end. */
interface TransitionEvents {
  addListener: (event: 'transitionEnd', callback: () => void) => () => void;
}

/**
 * True once the screen's navigation transition has finished. A screen draws
 * its header and background straight away and mounts its heavy parts (long
 * lists, totals, previews) after the animation, so the transition itself has
 * frames to spare instead of competing with a first render.
 *
 * The fallback timer covers the cases where no transition runs at all (a cold
 * start, the web export), so the content never waits longer than a page change.
 */
export function useAfterTransition(): boolean {
  const navigation = useNavigation();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      setReady(true);
    };

    const unsubscribe = (navigation as unknown as TransitionEvents).addListener(
      'transitionEnd',
      finish,
    );
    const timer = setTimeout(finish, motion.screen + 100);

    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [navigation]);

  return ready;
}
