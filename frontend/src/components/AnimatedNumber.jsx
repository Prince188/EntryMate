import React, { useEffect, useRef, useState } from 'react';
import './dashboard-motion.css';

const numberFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

export default function AnimatedNumber({ value, currency = false }) {
  const target = Number(value) || 0;
  const [display, setDisplay] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? target : 0
  );
  const current = useRef(display);
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame;
    const finish = () => {
      cancelAnimationFrame(frame);
      current.current = target;
      setDisplay(target);
    };
    if (motion.matches || current.current === target) {
      finish();
      return;
    }
    const from = current.current;
    let start;
    const tick = (time) => {
      if (start === undefined) start = time;
      const progress = Math.min(1, (time - start) / 850);
      const next = from + (target - from) * (1 - Math.pow(1 - progress, 3));
      current.current = next;
      setDisplay(next);
      if (progress < 1) frame = requestAnimationFrame(tick);
      else finish();
    };
    const onMotionChange = () => { if (motion.matches) finish(); };
    motion.addEventListener('change', onMotionChange);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener('change', onMotionChange);
    };
  }, [target]);
  const format = (n) => (currency ? '₹' : '') + numberFormat.format(Math.round(n));
  return <><span aria-hidden="true">{format(display)}</span><span className="sr-only">{format(target)}</span></>;
}
