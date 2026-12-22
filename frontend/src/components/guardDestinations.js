import {
  ScanLine, Eye, Users, History, UserPlus, UserRound,
} from 'lucide-react';

export function guardDestinations({ expected = 0, inside = 0 } = {}) {
  return [
    {
      title: 'Gate operations',
      items: [
        { to: '/guard/verify', icon: ScanLine, title: 'Verify visitor', description: 'Check OTP or QR passes and allow entry.', primary: true },
        { to: '/guard/expected', icon: Eye, title: 'Expected visitors', description: 'See approved visitors and walk-ins due today.', count: expected },
        { to: '/guard/inside', icon: Users, title: 'Currently inside', description: 'View visitors inside and record exits.', count: inside },
        { to: '/guard/walk-in', icon: UserPlus, title: 'Walk-in registration', description: 'Register a visitor who arrived without an invite.' },
        { to: '/guard/history', icon: History, title: 'Visitor history', description: 'Browse completed check-ins and check-outs.' },
      ],
    },
    {
      title: 'Account',
      items: [
        { to: '/guard/profile', icon: UserRound, title: 'Profile', description: 'View your guard account and assigned gates.' },
      ],
    },
  ];
}
