import React from 'react';
import { Link } from 'react-router-dom';
import lightWordmark from '../assets/brand/light-wordmark.webp';
import darkWordmark from '../assets/brand/dark-wordmark.webp';
import lightMark from '../assets/brand/light-mark.webp';
import darkMark from '../assets/brand/dark-mark.webp';
import lightLockup from '../assets/brand/light-lockup.webp';
import darkLockup from '../assets/brand/dark-lockup.webp';
import './brand-logo.css';

const logos = {
  light: { wordmark: lightWordmark, mark: lightMark, lockup: lightLockup },
  dark: { wordmark: darkWordmark, mark: darkMark, lockup: darkLockup },
};

export default function BrandLogo({ surface = 'light', format = 'wordmark', className = '' }) {
  return <Link to="/" className={`brand-logo brand-logo--${format} ${className}`} aria-label="EntryMate home">
    <img src={logos[surface][format]} alt="" width={format === 'mark' ? 28 : 132} height={28} decoding="async" />
  </Link>;
}
