/**
 * PencilNotes
 *
 * Shared hand-drawn annotation primitives for the public marketing pages:
 * scribble underlines, loose circles, red-pen cross-outs, rubber stamps,
 * pencil ticks, margin notes, sticky notes and marker highlights.
 *
 * Usage rule of thumb: at most one signature mark per section, handwritten
 * text stays large enough to read, and every mark is decorative
 * (`aria-hidden`) so screen readers keep the underlying copy.
 */

/** Hand-drawn scribble underline that sits under the wrapped inline text. */
export function ScribbleUnderline({ children }) {
  return (
    <span className="relative inline-block whitespace-nowrap">
      {children}
      <svg
        aria-hidden="true"
        viewBox="0 0 200 14"
        preserveAspectRatio="none"
        className="absolute -bottom-[0.12em] left-0 h-[0.28em] w-full text-[#416B95]"
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
      >
        <path d="M3 9C45 4 80 11 118 7c28-3 55-2 79 1" />
        <path d="M12 11c40-3 90-5 150-3" opacity="0.55" strokeWidth="2.5" />
      </svg>
    </span>
  );
}

/** Loose hand-drawn ellipse circling an inline phrase. */
export function HandCircle({ children, strokeClassName = 'text-[#416B95]' }) {
  return (
    <span className="relative inline-block px-[0.18em]">
      {children}
      <svg
        aria-hidden="true"
        viewBox="0 0 220 70"
        preserveAspectRatio="none"
        className={`pointer-events-none absolute -inset-x-[0.1em] -inset-y-[0.14em] h-[calc(100%+0.28em)] w-[calc(100%+0.2em)] ${strokeClassName}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
      >
        <path d="M28 12C80 4 176 6 206 20c14 9 10 30-28 40C120 66 40 62 16 48 4 38 10 16 62 9" />
        <path d="M40 18c52-7 128-5 158 6" opacity="0.5" strokeWidth="2.5" />
      </svg>
    </span>
  );
}

/** Word crossed out in red pen, with a handwritten correction beside it. */
export function CrossedWord({ children, correction }) {
  return (
    <span className="inline-block whitespace-nowrap">
      <span className="relative inline-block px-0.5 text-[#52647A] line-through decoration-[#b45309] decoration-[2.5px]">
        {children}
      </span>{' '}
      <span aria-hidden="true" className="hand-note -rotate-2 text-[1.05em] leading-none text-[#b45309]">
        ↑ {correction}
      </span>
    </span>
  );
}

/** Rotated rubber-stamp label, as if stamped onto a receipt or notice. */
export function Stamp({ text, className = '' }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block border-[2.5px] border-[#416B95]/70 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-[#416B95] ${className}`}
      style={{
        borderRadius: '255px 15px 225px 15px / 15px 225px 15px 255px',
        transform: 'rotate(-7deg)',
      }}
    >
      {text}
    </span>
  );
}

/** Pencil tick drawn as a loose two-stroke check. */
export function HandTick({ className = '' }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 30 24"
      className={`h-[18px] w-[22px] shrink-0 text-[#416B95] ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="3.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 13.5C7 16 9.5 18.5 11.5 21 14 12.5 19 6.5 27 3" />
    </svg>
  );
}

/** Handwritten margin note with a small drawn arrow, used sparingly across the page. */
export function HandNote({ text, className = '' }) {
  return (
    <span className={`inline-flex items-start gap-1.5 text-[#416B95] ${className}`}>
      <svg
        aria-hidden="true"
        viewBox="0 0 34 22"
        className="mt-1 h-4 w-6 shrink-0 -scale-x-100"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <path d="M4 4c9 8 16 11 26 10" />
        <path d="M25 9l6 5-7 3" />
      </svg>
      <span className="hand-note text-[21px] leading-[1.1]">{text}</span>
    </span>
  );
}

/** Small taped sticky note with a handwritten tip. */
export function StickyNote({ text, className = '' }) {
  return (
    <span
      className={`relative inline-block -rotate-1 border border-black/[0.10] bg-[#fff3c4] px-3.5 pb-2.5 pt-4 shadow-[0_6px_16px_rgba(36,59,90,0.10)] ${className}`}
    >
      <span
        aria-hidden="true"
        className="absolute -top-2.5 left-1/2 h-5 w-16 -translate-x-1/2 rotate-[-2deg] bg-[#e9dcb8]/80"
      />
      <span className="hand-note block text-[19px] leading-[1.15] text-[#243B5A]">{text}</span>
    </span>
  );
}

/** Marker swipe behind a key phrase, like a highlighter on a printed notice. */
export function MarkerHighlight({ children }) {
  return <span className="marker-highlight">{children}</span>;
}
