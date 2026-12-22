import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  animatableProperties,
  validateAnimationClip,
  wrapClipTime,
  type AnimationClip,
  type AnimationKey,
  type AnimationTrack,
} from '../core/animations';
import { findNode, uid } from '../core/document';
import { resolveNodeDef } from '../core/registry';
import { formatPropertyValue } from '../core/tokens';
import type { PageFile, PropertyDef, PropertyValue, SceneNode } from '../core/types';
import { InlineConfirm } from './InlineConfirm';
import { InspectorField } from './InspectorField';

interface AnimationPanelProps {
  page: PageFile;
  /** Single hierarchy/canvas selection (authored tree node) for Add track. */
  selectedNode: SceneNode | null;
  onAnimationsChange: (animations: AnimationClip[]) => void;
  /** Scrub/playback pose driver: null clip clears canvas overrides. */
  onSample: (clip: AnimationClip | null, time: number) => void;
  onSelectNode: (nodeId: string) => void;
}

const SPEEDS = [0.25, 0.5, 1, 1.5, 2] as const;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function captureValue(node: SceneNode, property: PropertyDef): PropertyValue {
  return node.props[property.name] ?? property.default;
}

/** PropertyDef behind a track, for the key-value editor (undefined if the node is gone). */
function trackPropertyDef(root: SceneNode, track: AnimationTrack): PropertyDef | undefined {
  const node = findNode(root, track.nodeId);
  return node
    ? resolveNodeDef(node.type).properties.find((property) => property.name === track.property)
    : undefined;
}

/**
 * Timeline editor (SPEC-0008 A4): Godot AnimationPlayer grammar in the
 * bottom drawer — clip library, transport with scrub/play, track lanes with
 * draggable keyframe diamonds, explicit Set-key capture at the playhead.
 * Scrubbing and playback drive canvas style overrides through onSample.
 */
export function AnimationPanel({ page, selectedNode, onAnimationsChange, onSample, onSelectNode }: AnimationPanelProps) {
  const clips = page.animations ?? [];
  const [selectedClipId, setSelectedClipId] = useState<string | null>(() => clips[0]?.id ?? null);
  const clip = clips.find((c) => c.id === selectedClipId) ?? clips[0] ?? null;
  const clipRef = useRef<AnimationClip | null>(null);
  clipRef.current = clip;

  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [selectedKeyAt, setSelectedKeyAt] = useState<number | null>(null);
  const [trackProperty, setTrackProperty] = useState('');
  const [error, setError] = useState('');
  const [durationDraft, setDurationDraft] = useState('');
  const [confirmDeleteClip, setConfirmDeleteClip] = useState(false);
  const playRef = useRef<{ startStamp: number; startTime: number } | null>(null);

  // Keep the duration field in sync when the clip changes.
  useEffect(() => {
    setDurationDraft(clip ? String(clip.duration) : '');
    setTime(0);
    setPlaying(false);
    setSelectedKeyAt(null);
    setConfirmDeleteClip(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip?.id]);

  // Clear canvas overrides on unmount / clip switch.
  useEffect(() => {
    return () => onSample(null, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateClips = (next: AnimationClip[]) => {
    for (const c of next) {
      try {
        validateAnimationClip(c);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Invalid animation clip.');
        return;
      }
    }
    setError('');
    onAnimationsChange(next);
  };

  const updateClip = (next: AnimationClip) => {
    updateClips(clips.map((c) => (c.id === next.id ? next : c)));
  };

  const seekTo = (nextTime: number) => {
    const current = clipRef.current;
    if (!current) return;
    const clamped = Math.min(current.duration, Math.max(0, nextTime));
    setTime(clamped);
    onSample(current, clamped);
  };

  // Playback driver: requestAnimationFrame, Godot seek/speed semantics.
  useEffect(() => {
    if (!playing) return;
    playRef.current = { startStamp: performance.now(), startTime: time };
    let raf = 0;
    // The canvas samples every frame; the panel's own re-render (playhead,
    // scrubber) is throttled so a long timeline does not rebuild at 60fps.
    let lastUiUpdate = 0;
    const tick = () => {
      const current = clipRef.current;
      const start = playRef.current;
      if (!current || !start) {
        setPlaying(false);
        return;
      }
      const now = performance.now();
      const elapsed = ((now - start.startStamp) / 1000) * speed;
      const next = wrapClipTime(current, start.startTime + elapsed);
      onSample(current, next);
      if (now - lastUiUpdate >= 33) {
        lastUiUpdate = now;
        setTime(next);
      }
      if (!current.loop && start.startTime + elapsed >= current.duration) {
        setTime(next);
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, speed]);

  const stop = () => {
    setPlaying(false);
    setTime(0);
    onSample(null, 0);
  };

  const createClip = () => {
    const created: AnimationClip = {
      id: uid(),
      name: `Clip ${clips.length + 1}`,
      duration: 2,
      loop: false,
      autoplay: false,
      tracks: [],
    };
    onAnimationsChange([...clips, created]);
    setSelectedClipId(created.id);
    setSelectedTrackId(null);
    setSelectedKeyAt(null);
  };

  const deleteClip = () => {
    if (!clip) return;
    const next = clips.filter((c) => c.id !== clip.id);
    onAnimationsChange(next);
    setSelectedClipId(next[0]?.id ?? null);
    stop();
  };

  const duplicateClip = () => {
    if (!clip) return;
    const copy: AnimationClip = {
      ...structuredClone(clip),
      id: uid(),
      name: `${clip.name} copy`,
      tracks: clip.tracks.map((track) => ({ ...track, id: uid() })),
    };
    onAnimationsChange([...clips, copy]);
    setSelectedClipId(copy.id);
  };

  const selectedTrack: AnimationTrack | null =
    clip?.tracks.find((track) => track.id === selectedTrackId) ?? clip?.tracks[0] ?? null;

  const nodeName = (nodeId: string) => findNode(page.root, nodeId)?.name ?? nodeId;

  const addTrack = () => {
    if (!clip || !selectedNode) return;
    const properties = animatableProperties(selectedNode);
    const property = properties.find((p) => p.name === trackProperty) ?? properties[0];
    if (!property) return;
    const track: AnimationTrack = {
      id: uid(),
      nodeId: selectedNode.id,
      property: property.name,
      keys: [{ at: round2(time), value: captureValue(selectedNode, property) }],
    };
    updateClip({ ...clip, tracks: [...clip.tracks, track] });
    setSelectedTrackId(track.id);
    setSelectedKeyAt(track.keys[0].at);
  };

  /** A7 affordance: one click keys a property of the selected node at the
   * playhead, creating its track on first use (kept in this lazy panel so
   * the initial bundle stays within budget — see SPEC-0008 A1). */
  const keyProperty = (property: PropertyDef) => {
    if (!clip || !selectedNode) return;
    const at = round2(time);
    const value = captureValue(selectedNode, property);
    const existing = clip.tracks.find(
      (track) => track.nodeId === selectedNode.id && track.property === property.name,
    );
    if (!existing) {
      const track: AnimationTrack = {
        id: uid(),
        nodeId: selectedNode.id,
        property: property.name,
        keys: [{ at, value }],
      };
      updateClip({ ...clip, tracks: [...clip.tracks, track] });
      setSelectedTrackId(track.id);
    } else {
      const keys = [...existing.keys.filter((key) => key.at !== at), { at, value }].sort((a, b) => a.at - b.at);
      updateClip({
        ...clip,
        tracks: clip.tracks.map((track) => (track.id === existing.id ? { ...track, keys } : track)),
      });
      setSelectedTrackId(existing.id);
    }
    setSelectedKeyAt(at);
    onSelectNode(selectedNode.id);
  };

  const setKeyAtPlayhead = () => {
    if (!clip || !selectedTrack) return;
    const target = findNode(page.root, selectedTrack.nodeId);
    if (!target) return;
    const property = animatableProperties(target).find((p) => p.name === selectedTrack.property);
    if (!property) return;
    const at = round2(time);
    const value = captureValue(target, property);
    const keys = [
      ...selectedTrack.keys.filter((key) => key.at !== at),
      { at, value },
    ].sort((a, b) => a.at - b.at);
    updateClip({
      ...clip,
      tracks: clip.tracks.map((track) => (track.id === selectedTrack.id ? { ...track, keys } : track)),
    });
    setSelectedKeyAt(at);
  };

  const deleteSelectedKey = () => {
    if (!clip || !selectedTrack || selectedKeyAt === null) return;
    const keys = selectedTrack.keys.filter((key) => key.at !== selectedKeyAt);
    if (keys.length === 0) {
      updateClip({ ...clip, tracks: clip.tracks.filter((track) => track.id !== selectedTrack.id) });
      setSelectedTrackId(null);
    } else {
      updateClip({
        ...clip,
        tracks: clip.tracks.map((track) => (track.id === selectedTrack.id ? { ...track, keys } : track)),
      });
    }
    setSelectedKeyAt(null);
  };

  const moveKey = (trackId: string, fromAt: number, toAt: number) => {
    // Read the live clip: a drag fires many moves and the render closure is stale.
    const current = clipRef.current;
    if (!current) return;
    const clamped = Math.min(current.duration, Math.max(0, round2(toAt)));
    const track = current.tracks.find((entry) => entry.id === trackId);
    const dragged = track?.keys.find((key) => key.at === fromAt);
    if (!track || !dragged) return;
    // The landing time wins over an occupant: duplicate times are invalid and
    // would make updateClip reject the whole drag.
    const keys = track.keys
      .filter((key) => key.at !== fromAt && key.at !== clamped)
      .concat({ ...dragged, at: clamped })
      .sort((a, b) => a.at - b.at);
    updateClip({
      ...current,
      tracks: current.tracks.map((entry) => (entry.id === trackId ? { ...entry, keys } : entry)),
    });
    setSelectedKeyAt(clamped);
    seekTo(clamped);
  };

  const selectedKey =
    selectedTrack && selectedKeyAt !== null
      ? selectedTrack.keys.find((key) => key.at === selectedKeyAt)
      : undefined;
  const selectedKeyProperty = selectedTrack ? trackPropertyDef(page.root, selectedTrack) : undefined;

  /** Edit the selected key's value in place (the canvas pose follows on seek). */
  const updateKeyValue = (value: PropertyValue) => {
    if (!clip || !selectedTrack || selectedKeyAt === null) return;
    updateClip({
      ...clip,
      tracks: clip.tracks.map((track) =>
        track.id === selectedTrack.id
          ? {
              ...track,
              keys: track.keys.map((entry) =>
                entry.at === selectedKeyAt ? { ...entry, value } : entry,
              ),
            }
          : track,
      ),
    });
  };

  const onDiamondPointerDown = (event: ReactPointerEvent<HTMLButtonElement>, track: AnimationTrack, key: AnimationKey) => {
    if (event.button !== 0) return;
    event.preventDefault();
    setSelectedTrackId(track.id);
    setSelectedKeyAt(key.at);
    onSelectNode(track.nodeId);
    const lane = (event.currentTarget.closest('.anim-lane-track') as HTMLElement | null) ?? event.currentTarget;
    let currentAt = key.at;
    const move = (moveEvent: PointerEvent) => {
      const rect = lane.getBoundingClientRect();
      if (rect.width <= 0 || !clipRef.current) return;
      const ratio = (moveEvent.clientX - rect.left) / rect.width;
      const target = ratio * clipRef.current.duration;
      moveKey(track.id, currentAt, target);
      currentAt = Math.min(clipRef.current.duration, Math.max(0, round2(target)));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const commitDuration = () => {
    if (!clip) return;
    const value = Number.parseFloat(durationDraft);
    if (!Number.isFinite(value) || value <= 0) {
      setDurationDraft(String(clip.duration));
      return;
    }
    const clamped = round2(value);
    const beyond = clip.tracks.some((track) => track.keys.some((key) => key.at > clamped));
    if (beyond) {
      setError(`Keys beyond ${clamped}s exist — move or delete them before shortening the clip.`);
      setDurationDraft(String(clip.duration));
      return;
    }
    setError('');
    updateClip({ ...clip, duration: clamped });
  };

  const ticks = useMemo(() => {
    if (!clip) return [];
    const out: number[] = [];
    for (let t = 0; t <= clip.duration + 1e-9; t += 0.5) out.push(round2(t));
    return out;
  }, [clip]);

  const animatableForSelected = selectedNode ? animatableProperties(selectedNode) : [];
  const effectiveTrackProperty =
    animatableForSelected.find((p) => p.name === trackProperty) ?? animatableForSelected[0];

  return (
    <div className="animation-editor">
      {/* Clip library */}
      <div className="anim-clip-pane">
        <div className="token-list-header">
          <h3 className="token-inspector-title">Clips</h3>
          <button type="button" className="button ghost" onClick={createClip}>
            + New clip
          </button>
        </div>
        {clips.length === 0 ? (
          <p className="panel-hint">No animation clips yet. Create one, then add tracks for the selected node.</p>
        ) : (
          <ul className="token-listbox">
            {clips.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className={`token-list-row${clip?.id === c.id ? ' is-selected' : ''}`}
                  aria-current={clip?.id === c.id ? 'true' : undefined}
                  onClick={() => {
                    setSelectedClipId(c.id);
                    stop();
                  }}
                >
                  <span className="token-row-name">{c.name}</span>
                  <span className="token-row-value">
                    {c.duration}s{c.loop ? ' · loop' : ''}{c.autoplay ? ' · autoplay' : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {clip && (
          <div className="anim-clip-fields">
            <div className="token-field">
              <label htmlFor="anim-clip-name">Name</label>
              <input
                id="anim-clip-name"
                type="text"
                value={clip.name}
                onChange={(event) => updateClip({ ...clip, name: event.target.value })}
              />
            </div>
            <div className="token-field">
              <label htmlFor="anim-clip-duration">Duration (s)</label>
              <input
                id="anim-clip-duration"
                type="number"
                inputMode="decimal"
                min="0.1"
                step="0.1"
                value={durationDraft}
                onChange={(event) => setDurationDraft(event.target.value)}
                onBlur={commitDuration}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
                }}
              />
            </div>
            <label className="anim-check">
              <input
                type="checkbox"
                checked={clip.loop}
                onChange={(event) => updateClip({ ...clip, loop: event.target.checked })}
              />{' '}
              Loop
            </label>
            <label className="anim-check">
              <input
                type="checkbox"
                checked={clip.autoplay}
                onChange={(event) => updateClip({ ...clip, autoplay: event.target.checked })}
              />{' '}
              Autoplay on page load
            </label>
            <div className="token-inspector-actions">
              <button type="button" className="button ghost" onClick={duplicateClip}>
                Duplicate
              </button>
              <button type="button" className="button ghost" onClick={() => setConfirmDeleteClip(true)}>
                Delete clip
              </button>
            </div>
            {confirmDeleteClip && (
              <InlineConfirm
                message={`Delete clip “${clip.name}” with ${clip.tracks.length} track${clip.tracks.length === 1 ? '' : 's'}?`}
                confirmLabel="Confirm delete"
                onConfirm={() => {
                  setConfirmDeleteClip(false);
                  deleteClip();
                }}
                onCancel={() => setConfirmDeleteClip(false)}
              />
            )}
            <div className="anim-key-section">
              <h4 className="token-group-title">Key a property</h4>
              {selectedNode ? (
                <div className="anim-key-prop-list">
                  {animatableProperties(selectedNode).map((property) => {
                    const keyed = clip.tracks.some(
                      (track) => track.nodeId === selectedNode.id && track.property === property.name,
                    );
                    return (
                      <button
                        key={property.name}
                        type="button"
                        className="button ghost anim-key-prop"
                        aria-label={`Key ${property.label} at playhead`}
                        onClick={() => keyProperty(property)}
                      >
                        {property.label}
                        {keyed ? ' ◆' : ''}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="panel-hint">Select a node to key its properties.</p>
              )}
              <p className="panel-hint">
                One click creates the track (if needed) and sets a key at the playhead from the node’s current
                value.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Timeline */}
      <div className="anim-timeline-pane">
        {clip ? (
          <>
            <div className="anim-transport">
              <button
                type="button"
                className="button ghost"
                aria-label={playing ? 'Pause' : 'Play'}
                onClick={() => {
                  if (playing) {
                    setPlaying(false);
                  } else {
                    if (time >= clip.duration) setTime(0);
                    setPlaying(true);
                  }
                }}
              >
                {playing ? 'Pause' : 'Play'}
              </button>
              <button type="button" className="button ghost" onClick={stop}>
                Stop
              </button>
              <span className="anim-time-readout" role="status">
                {time.toFixed(2)}s / {clip.duration.toFixed(2)}s
              </span>
              <label className="anim-speed">
                Speed{' '}
                <select
                  aria-label="Playback speed"
                  value={speed}
                  onChange={(event) => setSpeed(Number(event.target.value))}
                >
                  {SPEEDS.map((s) => (
                    <option key={s} value={s}>
                      {s}×
                    </option>
                  ))}
                </select>
              </label>
              <span className="bottom-drawer-spacer" />
              <button
                type="button"
                className="button ghost"
                disabled={!selectedTrack}
                aria-label="Set key at playhead"
                title="Capture the track node’s current value at the playhead"
                onClick={setKeyAtPlayhead}
              >
                ◆ Set key
              </button>
              <button
                type="button"
                className="button ghost"
                disabled={selectedKeyAt === null}
                aria-label="Delete selected key"
                onClick={deleteSelectedKey}
              >
                Delete key
              </button>
            </div>
            <input
              type="range"
              className="anim-scrubber"
              aria-label="Scrub timeline"
              min={0}
              max={clip.duration}
              step={0.01}
              value={time}
              onChange={(event) => {
                setPlaying(false);
                seekTo(Number(event.target.value));
              }}
            />
            <div
              className="anim-lanes"
              role="group"
              aria-label="Animation tracks"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Home' || event.key === 'End') {
                  event.preventDefault();
                  setPlaying(false);
                  seekTo(event.key === 'Home' ? 0 : clip.duration);
                  return;
                }
                if ((event.key === ' ' || event.code === 'Space') && event.target === event.currentTarget) {
                  event.preventDefault();
                  setPlaying((value) => !value);
                  return;
                }
                if (event.key === 'Delete' && selectedKeyAt !== null) {
                  event.preventDefault();
                  deleteSelectedKey();
                  return;
                }
                // Keyboard retiming: 0.05s per press, 0.5s with Shift.
                if (
                  (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
                  selectedKeyAt !== null &&
                  selectedTrack
                ) {
                  event.preventDefault();
                  const step = event.shiftKey ? 0.5 : 0.05;
                  moveKey(
                    selectedTrack.id,
                    selectedKeyAt,
                    selectedKeyAt + (event.key === 'ArrowRight' ? step : -step),
                  );
                }
              }}
            >
              <div className="anim-ruler" aria-hidden>
                {ticks.map((t) => (
                  <span key={t} className="anim-ruler-tick" style={{ left: `${(t / clip.duration) * 100}%` }} />
                ))}
                {ticks
                  .filter((t) => Number.isInteger(t))
                  .map((t) => (
                    <span key={`label-${t}`} className="anim-ruler-label" style={{ left: `${(t / clip.duration) * 100}%` }}>
                      {t}s
                    </span>
                  ))}
              </div>
              {clip.tracks.length === 0 ? (
                <p className="panel-hint">
                  No tracks yet. Select a node in the hierarchy, then add a track below.
                </p>
              ) : (
                clip.tracks.map((track) => (
                  <div key={track.id} className="anim-lane">
                    <button
                      type="button"
                      className={`anim-lane-label${selectedTrack?.id === track.id ? ' is-selected' : ''}`}
                      aria-pressed={selectedTrack?.id === track.id}
                      onClick={() => {
                        setSelectedTrackId(track.id);
                        onSelectNode(track.nodeId);
                      }}
                    >
                      <span className="token-row-name">{nodeName(track.nodeId)}</span>
                      <span className="token-row-value">{track.property}</span>
                    </button>
                    <div className="anim-lane-track">
                      <span className="anim-lane-line" aria-hidden />
                      {track.keys.map((key) => (
                        <button
                          key={`${track.id}-${key.at}`}
                          type="button"
                          className={`anim-key-diamond${selectedTrack?.id === track.id && selectedKeyAt === key.at ? ' is-selected' : ''}`}
                          style={{ left: `${(key.at / clip.duration) * 100}%` }}
                          aria-label={`Key at ${key.at} seconds for ${track.property}: ${formatPropertyValue(key.value)}`}
                          title={`${key.at}s · ${formatPropertyValue(key.value)}`}
                          onPointerDown={(event) => onDiamondPointerDown(event, track, key)}
                          onClick={() => {
                            setSelectedTrackId(track.id);
                            setSelectedKeyAt(key.at);
                            onSelectNode(track.nodeId);
                            seekTo(key.at);
                          }}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      className="button ghost anim-track-delete"
                      aria-label={`Delete track ${track.property} on ${nodeName(track.nodeId)}`}
                      onClick={() =>
                        updateClip({ ...clip, tracks: clip.tracks.filter((t) => t.id !== track.id) })
                      }
                    >
                      ×
                    </button>
                  </div>
                ))
              )}
              <div className="anim-lane anim-add-lane">
                <span className="anim-lane-label anim-add-label">
                  {selectedNode ? `Selected: ${selectedNode.name}` : 'Select a node to add a track'}
                </span>
                <span className="anim-add-controls">
                  <select
                    aria-label="Track property"
                    value={effectiveTrackProperty?.name ?? ''}
                    disabled={!selectedNode || animatableForSelected.length === 0}
                    onChange={(event) => setTrackProperty(event.target.value)}
                  >
                    {animatableForSelected.map((property) => (
                      <option key={property.name} value={property.name}>
                        {property.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="button ghost"
                    disabled={!selectedNode || !effectiveTrackProperty}
                    onClick={addTrack}
                  >
                    + Track
                  </button>
                </span>
                <span className="anim-lane-track" aria-hidden />
              </div>
              {selectedTrack && selectedKey && (
                <div className="anim-selected-key">
                  <p className="panel-hint" role="status">
                    Key {selectedKeyAt}s · {selectedTrack.property} ={' '}
                    {formatPropertyValue(selectedKey.value)}. Arrows retime (Shift ×10), Delete
                    removes.
                  </p>
                  {selectedKeyProperty ? (
                    <InspectorField
                      key={`${selectedTrack.id}:${selectedKeyAt}`}
                      property={selectedKeyProperty}
                      value={selectedKey.value}
                      onChange={(value) => updateKeyValue(value as PropertyValue)}
                    />
                  ) : (
                    <div className="field">
                      <label className="field-label" htmlFor="anim-key-value">
                        Value
                      </label>
                      <div className="field-control">
                        <input
                          id="anim-key-value"
                          value={String(selectedKey.value)}
                          onChange={(event) => updateKeyValue(event.target.value)}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        ) : (
          <p className="panel-hint">Create a clip to start animating. Clips are exported as CSS keyframes (autoplay) or played from interactions.</p>
        )}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
