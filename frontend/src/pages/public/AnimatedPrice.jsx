import React, { useEffect, useRef, useState } from 'react';
import { IN_RUPEE } from '../../utils/format';

export default function AnimatedPrice({ value }) {
  const target = Number(value) || 0;
  const element = useRef(null);
  const current = useRef(0);
  const [display, setDisplay] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!element.current || !('IntersectionObserver' in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { threshold: 0.15 });
    observer.observe(element.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      current.current = target;
      setDisplay(target);
      return;
    }
    const start = current.current;
    let frame;
    let started;
    const tick = (time) => {
      if (started === undefined) started = time;
      const progress = Math.min((time - started) / 650, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(start + (target - start) * eased);
      current.current = next;
      setDisplay(next);
      if (progress < 1) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [target, visible]);

  return <strong ref={element}>
    <span className="price-accessible">{IN_RUPEE(target)}</span>
    <span aria-hidden="true" className="price-number">{IN_RUPEE(display)}</span>
  </strong>;
}
