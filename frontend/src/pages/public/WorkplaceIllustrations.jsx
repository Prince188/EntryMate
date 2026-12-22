import React from 'react';

// Original line drawings for the public homepage.
const ink = 'var(--art-ink, #304b69)';
const blue = 'var(--art-blue, #648db3)';
const pale = 'var(--art-pale, #dce7f1)';

function Drawing({ label, children, viewBox = '0 0 620 460' }) {
  return <svg viewBox={viewBox} role="img" aria-label={label} xmlns="http://www.w3.org/2000/svg">
    <g stroke={ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="white">{children}</g>
  </svg>;
}

function Visitor({ transform }) {
  return <g transform={transform}>
    {/* Hair and face */}
    <path d="M38 62 Q26 51 30 33 Q34 12 57 10 Q83 8 92 27 Q98 39 91 57 L79 70Z" fill={ink} />
    <path d="M43 36 Q52 36 63 23 Q70 38 89 41 L88 59 Q86 73 74 79 L73 91 L49 92 L50 73 Q39 68 39 57 Q30 52 34 45 Q38 41 43 47Z" />
    <path d="M66 49 l1 2 M82 49 l1 2 M72 50 l-2 10 5 1 M64 67 q7 5 14 -1 M42 50 q-6 -6 -5 2" fill="none" strokeWidth="2.2" />
    <path d="M37 35 q4 -14 18 -18 M44 32 q8 -12 21 -16 M69 18 q12 3 18 14" fill="none" stroke={pale} strokeWidth="1.7" />
    <path d="M60 44 q5 -3 10 -1 M79 43 l6 1 M58 59 l5 1" fill="none" strokeWidth="1.8" />
    <path d="M50 84 Q32 86 23 102 Q13 122 10 159 L22 181 L39 177 L34 218 Q64 227 95 217 L91 154 Q108 161 126 152 L151 138 L142 124 L115 133 L96 103 Q89 90 74 85 L63 100Z" fill={pale} />
    <path d="M50 84 l13 16 -11 15 -12 -26 M74 85 l-11 15 10 12 12 -22 M35 111 l-3 42 8 24 M91 111 l2 42 M48 144 q14 5 29 1" fill="none" strokeWidth="2.4" />
    <path d="M63 103 l4 43 M70 119 h2 M71 132 h2 M19 150 l10 4 M39 188 q8 8 17 8 M84 174 l-5 24 M46 205 q13 5 24 3 M110 140 l7 6" fill="none" strokeWidth="1.8" />
    <path d="M79 114 l11 -1 0 13 -11 1Z" fill="white" strokeWidth="1.7" />
    <path d="M82 118 l5 -1 M82 122 l5 -1" fill="none" strokeWidth="1.3" />
    <path d="M142 124 l14 -9 q7 -4 12 -1 l-8 7 16 -3 q7 1 4 6 l-27 15 -12 -1Z" />
    <path d="M21 176 q-4 10 2 17 l8 7 q7 4 9 -1 l-7 -9 6 3 q5 -1 1 -7 l-10 -11Z" />
    <path d="M37 216 l-5 47 11 61 22 0 2 -61 10 -43 M77 220 l4 45 17 59 22 -4 -13 -68 -13 -37" fill={ink} />
    <path d="M43 323 l-8 13 q-5 8 4 9 l31 -1 1 -19 M98 323 l3 17 31 1 q7 -2 2 -7 l-16 -13" fill={ink} />
    <path d="M27 200 l-7 27 M13 226 l28 5 6 33 q-18 6 -40 -2 l3 -31Z" fill={blue} />
    <path d="M18 229 q4 -16 13 -12 q8 2 8 15 M13 241 l27 4" fill="none" strokeWidth="2.4" />
  </g>;
}

function Receptionist({ transform }) {
  return <g transform={transform}>
    <path d="M33 63 Q19 48 25 27 Q31 8 51 7 Q76 2 90 23 Q99 42 89 61 L94 80 Q75 91 39 79Z" fill={ink} />
    <path d="M38 37 Q54 36 65 22 Q75 37 87 38 L85 60 Q82 73 69 78 L70 91 L46 94 L47 74 Q37 68 35 53 Q27 50 30 44 Q33 40 38 45Z" />
    <path d="M56 47 l1 2 M75 46 l1 2 M65 48 l-2 9 5 1 M54 64 q8 7 16 0" fill="none" strokeWidth="2.3" />
    <path d="M50 42 q5 -3 10 -1 M71 40 q5 -2 9 1 M45 58 l4 2" fill="none" strokeWidth="1.8" />
    <path d="M29 30 q3 -14 19 -19 M34 32 q8 -15 23 -20 M75 16 q10 5 13 16 M29 52 q1 13 9 20" fill="none" stroke={pale} strokeWidth="1.7" />
    <circle cx="38" cy="57" r="3" fill={pale} strokeWidth="1.5" />
    <path d="M45 85 Q23 89 15 107 L4 151 18 169 35 164 33 198 100 201 100 151 119 160 139 149 132 136 111 142 101 110 Q96 94 70 85 L57 99Z" fill={blue} />
    <path d="M45 85 l12 14 13 -14 M35 111 l-3 39 M92 109 l8 42 M43 128 q17 5 38 0" fill="none" strokeWidth="2.4" />
    <path d="M45 98 l-7 18 M76 96 l8 17 M45 142 q13 4 23 2 M82 148 l7 9 M23 135 l6 5" fill="none" strokeWidth="1.8" />
    <path d="M132 136 l11 -8 q6 -3 11 -1 l-6 6 13 -2 q6 2 1 6 l-23 13 -7 -2Z" />
    <path d="M12 152 q-5 8 3 15 l30 9 7 -12 -25 -12Z" />
  </g>;
}

function Colleague({ transform }) {
  return <g transform={transform}>
    <path d="M29 46 Q17 39 24 29 Q18 20 29 15 Q30 5 41 8 Q50 -1 60 7 Q72 3 78 13 Q90 17 87 29 Q94 38 85 48 L70 62Z" fill={ink} />
    <path d="M34 32 q12 3 24 -11 q9 11 24 13 l-2 22 q-4 14 -17 19 l1 12 -22 1 2 -17 q-11 -7 -13 -19 q-9 -3 -6 -10 q3 -4 9 1Z" />
    <path d="M40 41 q8 -5 15 0 M63 40 q8 -4 15 0 M54 43 l8 -1 M40 41 q-3 13 6 14 q10 1 10 -12 M63 42 q-2 12 7 12 q9 0 9 -13 M60 48 l-2 12 5 1 M50 65 q7 5 16 -1" fill="none" strokeWidth="2" />
    <path d="M42 81 q-21 4 -29 23 l-8 39 18 12 14 -9 0 37 57 2 -4 -41 13 7 13 -15 -17 -34 q-6 -15 -35 -21 l-12 13Z" fill="var(--art-wash, #f5faf9)" />
    <path d="M42 81 l10 13 12 -13 M29 104 l-5 38 M83 103 l7 39 M41 114 q17 6 34 0 M40 167 l20 5" fill="none" strokeWidth="2" />
    <path d="M32 17 q4 -6 10 -6 M48 10 q7 -4 14 1 M70 14 q9 3 12 11" fill="none" stroke={pale} strokeWidth="1.7" />
  </g>;
}

export function ReceptionIllustration() {
  return <Drawing label="Illustration of a visitor checking in with a workplace receptionist" viewBox="42 28 550 410">
    {/* Loose ink-wash backdrop */}
    <path d="M94 135 Q113 63 230 49 Q341 23 492 68 Q568 91 566 181 Q572 251 511 296 Q425 322 313 303 Q202 328 113 268 Q74 224 94 135Z" fill={pale} stroke="none" />
    <path d="M109 100 Q156 62 216 60 M480 78 q52 12 69 46 M103 247 q12 26 40 40" fill="none" stroke={blue} strokeWidth="2" />
    {/* Lobby window */}
    <path d="M293 69 l98 0 0 113 -98 0Z" fill="var(--art-wash, #f5faf9)" />
    <path d="M302 78 l80 0 0 95 -80 0Z M342 78 l0 95 M302 130 l80 0" fill="none" strokeWidth="2" />
    <path d="M308 122 l13 -24 M350 121 l14 -29" fill="none" stroke={blue} strokeWidth="2" />
    <Colleague transform="translate(268 132) scale(.8)" />
    <Receptionist transform="translate(382 91) scale(1.18)" />
    <Visitor transform="translate(101 63) scale(1.12)" />
    {/* Reception desk, screen and details */}
    <path d="M310 276 l187 -10 67 25 -188 17Z" fill="white" />
    <path d="M310 276 l66 32 188 -17 0 79 -187 23 -67 -37Z" fill={blue} />
    <path d="M376 308 l1 85 M391 322 l157 -18 M391 334 l157 -18" fill="none" strokeWidth="2" />
    <path d="M332 245 l47 -5 9 32 -48 5Z" fill={ink} />
    <path d="M339 249 l34 -3 5 21 -34 4Z" fill={pale} stroke="none" />
    <path d="M359 274 l3 8 20 -1 M317 284 l23 10" fill="none" strokeWidth="2.3" />
    {/* Small lobby plant and ink hatching */}
    <path d="M532 249 l22 -2 -3 25 -16 1Z" fill={pale} strokeWidth="2" />
    <path d="M543 247 q-4 -23 2 -38 M543 243 q-10 -15 -18 -18 M544 238 q8 -19 17 -22 M543 230 q-8 -11 -13 -17" fill="none" strokeWidth="2" />
    <path d="M544 218 q-11 -12 -3 -22 q10 10 3 22Z M534 235 q-15 -2 -18 -15 q15 1 18 15Z M550 232 q4 -17 18 -20 q-2 14 -18 20Z" fill={blue} strokeWidth="1.8" />
    <path d="M323 302 l0 33 M328 306 l0 33 M333 309 l0 33 M338 313 l0 32 M343 315 l0 33 M348 318 l0 33 M353 321 l0 31" fill="none" strokeWidth="1.4" />
    <path d="M67 414 q93 4 176 0 M285 414 q128 3 269 -10" fill="none" strokeWidth="2" />
    <path d="M265 94 l9 -12 M276 106 l16 -5 M267 119 l12 4" stroke={blue} fill="none" strokeWidth="2.5" />
  </Drawing>;
}

export function InvitationIllustration() {
  return <Drawing label="Illustration of an employee sending a visitor invitation">
    <path d="M89 126 Q131 49 273 53 Q433 37 525 125 Q557 207 510 300 Q385 368 220 323 Q83 303 89 126Z" fill={pale} stroke="none" />
    {/* Office chair and seated employee */}
    <path d="M104 176 q-13 -32 5 -43 q13 -9 39 -2 l17 105 -51 11Z" fill={blue} />
    <Colleague transform="translate(117 66) scale(1.25)" />
    {/* Laptop with invitation draft */}
    <g transform="translate(321 111) rotate(3 90 80)">
      <path d="M0 0 h174 q7 0 7 7 v116 H0Z" fill={ink} />
      <path d="M8 9 h165 v105 H8Z" fill="white" stroke="none" />
      <path d="M36 31 h105 v57 H36Z M36 31 l52 34 53 -34" fill={pale} stroke={blue} strokeWidth="2.5" />
      <path d="M-22 124 h224 l-13 12 H-9Z" fill={blue} />
      <path d="M63 127 h50" fill="none" strokeWidth="2" />
    </g>
    <path d="M72 272 l231 -23 239 26 -236 30Z" fill="white" />
    <path d="M72 272 l234 33 236 -30 v15 l-236 33 -234 -35Z" fill={blue} />
    <path d="M306 305 v18 M98 296 l-6 91 M514 294 l9 89 M80 400 q212 3 460 -4" fill="none" strokeWidth="2.2" />
    <path d="M238 249 q14 -10 26 -6 l21 9 -3 8 -25 -3 -11 4Z" fill="white" strokeWidth="2" />
    <path d="M105 247 l21 -2 2 20 -21 2Z M126 249 q14 -3 12 7 q-2 6 -11 6" fill="white" strokeWidth="2" />
    <path d="M267 93 l10 -11 M279 104 l15 -4 M285 117 l13 1" fill="none" stroke={blue} strokeWidth="2.3" />
  </Drawing>;
}

export function PassIllustration() {
  return <Drawing label="Illustration of a visitor showing a digital pass at reception">
    <path d="M70 143 Q136 54 289 62 Q460 43 541 143 Q572 224 508 306 Q382 357 188 325 Q67 290 70 143Z" fill={pale} stroke="none" />
    <Visitor transform="translate(64 64) scale(.94)" />
    <Receptionist transform="translate(387 75) scale(1.13)" />
    <path d="M346 275 l185 -12 34 22 -185 20Z M346 275 l34 30 185 -20 0 80 -185 25 -34 -32Z" fill={blue} />
    <path d="M380 305 v85 M397 319 l149 -17" fill="none" strokeWidth="2" />
    <g transform="translate(258 136) rotate(-8 35 60)">
      <rect width="72" height="119" rx="9" fill={ink} />
      <rect x="6" y="8" width="60" height="101" rx="5" stroke="none" />
      <path d="M17 29 h13 v13 H17Z M42 29 h13 v13 H42Z M17 54 h13 v13 H17Z M40 50 h7 v9 h9 v13 h-9 v-7 h-9Z" fill={ink} stroke="none" />
      <path d="M19 87 h34" stroke={blue} strokeWidth="3" />
    </g>
    <path d="M245 130 l-9 -10 M251 119 l-3 -13 M338 152 l13 -5 M340 164 l14 2 M50 408 q230 4 510 -8" fill="none" stroke={blue} strokeWidth="2.2" />
  </Drawing>;
}

export function RecordsIllustration() {
  return <Drawing label="Illustration of a workplace coordinator reviewing visitor records">
    <path d="M74 139 Q130 59 253 58 Q420 32 521 126 Q567 218 506 302 Q390 355 207 329 Q76 297 74 139Z" fill={pale} stroke="none" />
    <g transform="translate(305 82) rotate(3 96 85)">
      <rect width="196" height="174" rx="8" fill="white" />
      <path d="M0 27 h196 M15 14 h4 M27 14 h4 M39 14 h4" fill="none" strokeWidth="2" />
      <path d="M17 44 h75 M17 61 h161 M17 92 h161 M17 122 h161 M17 150 h161" fill="none" strokeWidth="2" />
      <circle cx="29" cy="78" r="7" fill={blue} stroke="none" /><circle cx="29" cy="107" r="7" fill={blue} stroke="none" /><circle cx="29" cy="136" r="7" fill={blue} stroke="none" />
    </g>
    <Receptionist transform="translate(108 67) scale(1.28)" />
    <path d="M74 289 l236 -23 218 32 -241 29Z" fill="white" />
    <path d="M74 289 l213 38 241 -29 0 18 -240 32 -214 -40Z" fill={blue} />
    <path d="M287 327 v21 M100 310 l-5 76 M492 320 l8 66 M79 399 q230 5 454 -3" fill="none" strokeWidth="2.5" />
    <path d="M359 276 l49 5 18 11 -52 4Z" fill={pale} />
    <path d="M267 90 l9 -11 M277 103 l16 -4" fill="none" stroke={blue} strokeWidth="2.4" />
  </Drawing>;
}

export function ProductIllustration() {
  return <Drawing label="Illustration of a workplace coordinator using EntryMate" viewBox="38 24 552 402">
    <path d="M82 137 Q126 57 255 54 Q427 37 528 123 Q572 208 514 298 Q394 354 207 323 Q76 300 82 137Z" fill={pale} stroke="none" />
    <path d="M102 175 q-15 -28 2 -40 q14 -9 41 -4 l21 102 -53 13Z" fill={blue} />
    <Colleague transform="translate(120 58) scale(1.28)" />
    <path d="M78 273 l233 -25 222 30 -238 32Z" fill="white" />
    <path d="M78 273 l217 37 238 -32 v15 l-238 34 -217 -38Z" fill={blue} />
    <path d="M295 310 v17 M100 297 l-4 88 M506 296 l9 88 M74 397 q201 4 467 -4" fill="none" strokeWidth="2.2" />
    <g transform="translate(318 110) rotate(3 85 70)">
      <path d="M0 0 h164 q7 0 7 7 v117 H0Z" fill={ink} />
      <path d="M8 9 h155 v106 H8Z" fill="white" stroke="none" />
      <path d="M-20 125 h211 l-12 12 H-8Z" fill={blue} />
      <path d="M24 30 h66 M24 47 h119 M24 66 h119 M24 86 h79" fill="none" stroke={blue} strokeWidth="2.4" />
      <path d="M119 83 l7 7 15 -17" fill="none" strokeWidth="2.5" />
    </g>
    <path d="M239 243 q13 -9 26 -6 l23 10 -4 8 -26 -4 -10 4Z" />
    <path d="M105 247 l21 -2 2 20 -21 2Z M126 249 q14 -3 12 7 q-2 6 -11 6" fill="white" strokeWidth="2" />
    <path d="M269 87 l9 -11 M280 100 l16 -5 M284 113 l13 1" fill="none" stroke={blue} strokeWidth="2.3" />
  </Drawing>;
}

export function JourneyIllustration() {
  return <Drawing label="Illustration of a visitor arriving at a workplace doorway" viewBox="38 24 552 402">
    <path d="M79 139 Q133 54 264 54 Q439 35 532 127 Q561 219 511 302 Q383 354 210 324 Q76 298 79 139Z" fill={pale} stroke="none" />
    {/* Open office doorway */}
    <path d="M331 67 h155 v258 H331Z" fill="var(--art-wash, #f5faf9)" />
    <path d="M343 80 h130 v231 H343Z" fill="white" />
    <path d="M343 80 l76 24 v193 l-76 14Z" fill={blue} />
    <path d="M356 98 l49 16 v87 l-49 -3Z" fill={pale} strokeWidth="2" />
    <path d="M398 222 h9 M434 101 l27 -10 M434 112 l27 -10" fill="none" strokeWidth="2" />
    <Visitor transform="translate(128 53) scale(1.1)" />
    {/* Pass carried by the visitor */}
    <g transform="translate(273 165) rotate(-7 22 28)">
      <rect width="44" height="56" rx="4" fill="white" />
      <path d="M9 10 h10 v10 H9Z M25 10 h10 v10 H25Z M9 27 h10 v10 H9Z M25 27 h9 v9 h-9Z" fill={ink} stroke="none" />
      <path d="M10 45 h24" stroke={blue} strokeWidth="2" />
    </g>
    <path d="M92 410 q165 4 420 -5 M289 129 l10 -10 M299 139 l15 -4 M300 151 l14 2" fill="none" stroke={blue} strokeWidth="2.3" />
    <path d="M508 306 l19 -4 12 8 -20 5Z M519 315 v15 M538 310 v15 M508 306 v16 l11 8 19 -5" fill={pale} strokeWidth="2" />
  </Drawing>;
}

export function PlanIllustration() {
  return <Drawing label="Illustration of a coordinator comparing workplace plans" viewBox="38 24 552 402">
    <path d="M79 139 Q125 59 257 54 Q418 35 526 122 Q566 208 509 305 Q384 353 209 327 Q78 303 79 139Z" fill={pale} stroke="none" />
    <Receptionist transform="translate(105 62) scale(1.3)" />
    <g transform="translate(332 79) rotate(8 55 77)">
      <rect width="114" height="151" rx="7" fill="white" />
      <path d="M17 21 h49 M17 42 h78 M17 56 h65 M17 84 h13 v13 H17Z M39 90 h53 M17 115 h13 v13 H17Z M39 121 h45" fill="none" strokeWidth="2" />
    </g>
    <g transform="translate(397 102) rotate(5 55 77)">
      <rect width="114" height="151" rx="7" fill="white" />
      <path d="M0 23 h114" stroke={blue} strokeWidth="3" />
      <path d="M17 13 h44 M17 42 h78 M17 56 h63 M17 84 l6 6 11 -13 M43 85 h48 M17 114 l6 6 11 -13 M43 114 h43" fill="none" strokeWidth="2.2" />
    </g>
    <path d="M73 280 l230 -25 234 31 -239 31Z" fill="white" />
    <path d="M73 280 l225 37 239 -31 v16 l-239 34 -225 -39Z" fill={blue} />
    <path d="M298 317 v19 M96 304 l-5 83 M512 306 l8 78 M77 401 q210 4 462 -4" fill="none" strokeWidth="2.2" />
    <path d="M103 251 l20 -2 2 20 -20 2Z M123 252 q12 -3 12 5 q-2 6 -11 6" fill="white" strokeWidth="2" />
    <path d="M274 91 l9 -12 M284 103 l16 -5 M287 116 l14 2" fill="none" stroke={blue} strokeWidth="2.3" />
  </Drawing>;
}

export function AboutIllustration() {
  return <Drawing label="Illustration of workplace colleagues welcoming a visitor together" viewBox="38 24 552 402">
    <path d="M79 139 Q126 54 264 54 Q438 35 532 127 Q561 219 511 302 Q383 354 210 324 Q76 298 79 139Z" fill={pale} stroke="none" />
    <path d="M293 67 h172 v137 H293Z" fill="var(--art-wash, #f5faf9)" />
    <path d="M303 77 h152 v117 H303Z M379 77 v117 M303 139 h152" fill="none" strokeWidth="2" />
    <path d="M311 127 l20 -37 M391 128 l18 -36" stroke={blue} fill="none" strokeWidth="2" />
    <Colleague transform="translate(109 82) scale(1.35)" />
    <Receptionist transform="translate(290 103) scale(1.3)" />
    <Visitor transform="translate(428 110) scale(.82)" />
    <path d="M82 302 l217 -26 230 32 -222 31Z" fill="white" />
    <path d="M82 302 l225 37 222 -31 v15 l-222 34 -225 -40Z" fill={blue} />
    <path d="M307 339 v18 M105 322 l-6 65 M503 327 l7 59 M80 401 q206 4 461 -4" fill="none" strokeWidth="2.2" />
    <path d="M187 292 l57 -7 24 9 -57 9Z" fill={pale} strokeWidth="2" />
    <path d="M260 93 l9 -11 M270 105 l16 -5 M275 117 l13 1" stroke={blue} fill="none" strokeWidth="2.3" />
  </Drawing>;
}
