export type Role = 'organisateur' | 'chrono';

export interface Me { id: string; username: string; display_name: string; role: Role; email: string | null }

export interface EventCfg {
  name: string; event_date: string; start_time: string; location: string; distance_km: number; max_laps: number;
  interval_minutes: number; team_min: number; team_max: number;
  current_lap: number; lap_started_at: string | null; finished: number; updated_at: string;
}

export interface LapInfo { lap: number; start: string | null; end: string | null; minutes: number | null; challenge_success: number | null }

export interface Runner {
  id: string; bib: string; name: string; participation: 'solo' | 'team'; team_name: string | null;
  status: 'En course' | 'DNF' | 'Disqualifié'; target_laps: number; experience: number | null; distance_km: number | null;
  expected_lap_minutes: number | null; profile_complete: number; profile_completed_at: string | null;
  dnf_lap: number | null; frozen_laps: number | null;
  laps: LapInfo[]; laps_done: number; started_current: boolean; arrived_current: boolean;
  last_passage_at: string | null;
}

export interface Passage {
  id: string; runner_id: string; lap: number; point: 'Départ' | 'Arrivée'; occurred_at: string;
  official_start_at: string | null; created_by: string | null; created_at: string; challenge_success: number | null;
}

export interface AppState {
  me: Me; serverTime: string; overdue_ms: number; event: EventCfg; runners: Runner[]; passages: Passage[]; challenges: { lap: number; description: string }[];
  rules: { teamMin: number; teamMax: number; relay: string };
}

