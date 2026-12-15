export type EventSource = "snapshot" | "seatgeek" | "ticketmaster" | "dcc_master_schedule";

export type EventLifecycleStatus =
  | "scheduled"
  | "postponed"
  | "rescheduled"
  | "cancelled"
  | "completed"
  | "past_unverified";

export type NormalizedEvent = {
  id: string;
  dccEventId?: string | null;
  source: EventSource;
  sourceId: string | null;
  name: string;
  startAt: string | null;
  startLocal: string | null;
  venueId: string;
  headliners: string[];
  artists: string[];
  artistNames: string[];
  image: string | null;
  ticketUrl: string | null;
  sourceUrl?: string | null;
  verifiedAt?: string | null;
  dateKey: string;
  originalDateKey?: string | null;
  lifecycleStatus?: EventLifecycleStatus | null;
  scheduleSource?: "dcc_master_event_schedule" | "local_fallback_ledger";
  slug: string;
};

export type NormalizedArtist = {
  id: string;
  name: string;
  eventIds?: string[];
  venueIds?: string[];
  dateKeys?: string[];
  showCount?: number;
  firstDate?: string | null;
  lastDate?: string | null;
  coArtists?: string[];
  spotifyId?: string;
  image?: string | null;
  genreHints?: string[];
  links?: {
    spotify?: string;
    instagram?: string;
    official?: string;
  };
};

export type EventsSnapshot = {
  generatedAt: string;
  verifiedAt?: string;
  year: number;
  events: NormalizedEvent[];
};

export type ArtistsSnapshot = {
  generatedAt: string;
  year: number;
  artists: NormalizedArtist[];
};
