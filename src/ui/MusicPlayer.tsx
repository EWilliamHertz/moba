import { useSyncExternalStore } from "react";
import {
  SCENE_LABEL,
  TRACKS,
  getMusicState,
  next,
  previous,
  seek,
  selectTrack,
  shuffleQueue,
  subscribeMusic,
  togglePlay,
  trackById,
} from "../audio/music";

export function useMusic() {
  return useSyncExternalStore(subscribeMusic, getMusicState, getMusicState);
}

function clock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${(whole % 60).toString().padStart(2, "0")}`;
}

const icon = {
  display: "block",
} as const;

function PreviousIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" style={icon}>
      <path d="M18.5 6.2v11.6L9.4 12l9.1-5.8Z" fill="currentColor" />
      <path d="M6 6v12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function NextIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" style={icon}>
      <path d="M5.5 6.2v11.6L14.6 12 5.5 6.2Z" fill="currentColor" />
      <path d="M18 6v12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" style={icon}>
      <path d="M8.2 5.4 19 12 8.2 18.6V5.4Z" fill="currentColor" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" style={icon}>
      <rect x="7.4" y="5.4" width="3.2" height="13.2" rx="1.1" fill="currentColor" />
      <rect x="13.4" y="5.4" width="3.2" height="13.2" rx="1.1" fill="currentColor" />
    </svg>
  );
}

function ShuffleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" style={icon}>
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 7h2.4c1.6 0 2.5.8 3.4 2l4.4 5.6c.9 1.2 1.8 2 3.4 2H20" />
        <path d="m17.6 5.4 2.6 2.6-2.6 2.6" />
        <path d="M4 17h2.4c1.6 0 2.5-.8 3.4-2l1.5-1.9" />
        <path d="M20 17h-2.4c-1.6 0-2.5-.8-3.4-2l-1-1.3" />
        <path d="m17.6 14.4 2.6 2.6-2.6 2.6" />
      </g>
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" style={icon}>
      <g stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
        <path d="M6.4 6.4 17.6 17.6" />
        <path d="M17.6 6.4 6.4 17.6" />
      </g>
    </svg>
  );
}

export function MusicPlayer({
  onClose,
  volume,
  onVolume,
}: {
  onClose: () => void;
  /** The Esc-menu volume, so both sliders stay the same number. */
  volume: number;
  onVolume: (volume: number) => void;
}) {
  const music = useMusic();
  const track = trackById(music.trackId);
  const length = music.duration > 0 ? music.duration : 0;
  const remaining = Math.max(0, length - music.position);
  const status = music.blocked
    ? "Click anywhere to start audio"
    : track?.note ?? "Pick a track below";

  return (
    <section className="music-dock" role="dialog" aria-label="Music player">
      <header className="music-head">
        <span className="music-live">
          <i className={music.playing ? "on" : ""} />
          Signal
        </span>
        <span className="music-head-scene">{SCENE_LABEL[music.scene]}</span>
        <button className="music-close" onClick={onClose} aria-label="Close music player">
          <CloseIcon />
        </button>
      </header>

      <div className="music-now">
        <div className={`music-art ${music.playing ? "is-playing" : ""}`} aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20">
            <g className="music-bars" fill="currentColor">
              <rect x="5" y="9" width="2.4" height="10" rx="1.2" />
              <rect x="10.8" y="4.6" width="2.4" height="14.4" rx="1.2" />
              <rect x="16.6" y="10.4" width="2.4" height="8.6" rx="1.2" />
            </g>
          </svg>
        </div>
        <div className="music-now-copy">
          <b>{track?.title ?? "Nothing playing"}</b>
          <small className={music.blocked ? "is-blocked" : ""}>{status}</small>
        </div>
      </div>

      <label className="music-scrub">
        <input
          type="range"
          min={0}
          max={length || 1}
          step={0.5}
          value={Math.min(music.position, length || 1)}
          onChange={(event) => seek(Number(event.target.value))}
          aria-label="Track position"
        />
        <span className="music-times">
          <span title="Elapsed">{clock(music.position)}</span>
          <span title="Time remaining" aria-label={`${clock(remaining)} remaining`}>
            -{clock(remaining)}
          </span>
        </span>
      </label>

      <div className="music-controls">
        <button
          onClick={previous}
          aria-label="Previous track"
          title="Previous"
          disabled={!music.trackId}
        >
          <PreviousIcon />
        </button>
        <button
          className="music-main"
          onClick={togglePlay}
          aria-label={music.playing ? "Pause" : "Play"}
          title={music.playing ? "Pause" : "Play"}
          disabled={!music.trackId}
        >
          {music.playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        <button onClick={next} aria-label="Next track" title="Next" disabled={!music.trackId}>
          <NextIcon />
        </button>
        <button
          className="music-shuffle"
          onClick={shuffleQueue}
          aria-label="Shuffle rotation"
          title="Shuffle rotation"
          disabled={!music.trackId}
        >
          <ShuffleIcon />
        </button>
      </div>

      <label className="music-volume">
        <span>Vol</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onChange={(event) => onVolume(Number(event.target.value))}
          aria-label="Music volume"
        />
      </label>

      <div className="music-queue">
        <p className="music-queue-head">
          Rotation <b>{music.queue.length}</b>
        </p>
        {music.queue.map((id, index) => {
          const entry = trackById(id);
          if (!entry) return null;
          return (
            <button
              key={id}
              className={`music-row ${id === music.trackId ? "active" : ""}`}
              onClick={() => selectTrack(id)}
              aria-current={id === music.trackId ? "true" : undefined}
            >
              <span className="music-row-index">{index + 1}</span>
              <span className="music-row-copy">
                <b>{entry.title}</b>
                <small>{entry.note}</small>
              </span>
              <span className="music-row-scene">{SCENE_LABEL[entry.scene]}</span>
            </button>
          );
        })}
        <p className="music-queue-head music-catalogue-head">Catalogue</p>
        {TRACKS.filter((entry) => !music.queue.includes(entry.id)).map((entry) => (
          <button key={entry.id} className="music-row" onClick={() => selectTrack(entry.id)}>
            <span className="music-row-index">·</span>
            <span className="music-row-copy">
              <b>{entry.title}</b>
              <small>{entry.note}</small>
            </span>
            <span className="music-row-scene">{SCENE_LABEL[entry.scene]}</span>
          </button>
        ))}
        <p className="music-note">
          Each screen shuffles its own rotation. New Flow exports join a scene by adding one line
          to TRACKS.
        </p>
      </div>
    </section>
  );
}
