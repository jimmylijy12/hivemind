import { SponsoredCard } from '../types';

// House promos only. The previous cards advertised real brands (Brave, Finimize) and an
// invented one with made-up claims and example.com links, which is a legal and App Review
// risk. Add paid placements here only once a real ad deal exists, with house: false.
// Free users are the only ones who see these, so they point at things that help them.
export const SPONSORED_CARDS: SponsoredCard[] = [
  {
    id: 'house-premium',
    house: true,
    emoji: '✨',
    accent: '#F5A524',
    headline: 'Read without limits',
    body: 'Premium removes the daily story limit and these promos. Ideas stay free for everyone.',
    image_url: null,
    source_name: 'HiveMind Premium',
    cta_label: 'See Premium',
    cta_url: '/upgrade',
  },
  {
    id: 'house-curate',
    house: true,
    emoji: '🎛️',
    accent: '#F5A524',
    headline: 'Make this feed yours',
    body: 'Pick the topics you care about and HiveMind will lead with them.',
    image_url: null,
    source_name: 'HiveMind',
    cta_label: 'Choose Topics',
    cta_url: '/curate',
  },
  {
    id: 'house-invite',
    house: true,
    emoji: '🐝',
    accent: '#F5A524',
    headline: 'Know someone who loves tech?',
    body: 'Send them HiveMind: the day\'s tech news, plus the stories behind it.',
    image_url: null,
    source_name: 'HiveMind',
    cta_label: 'Invite a Friend',
    cta_url: 'share:',
  },
];
