import { useRef, useState } from "react";
import { useNav } from "../store/navState";
import { audioBus } from "../audio/audioBus";
import { SOUND_IDS, type SoundId } from "../link/protocol";

const GROUPS: { title: string; ids: SoundId[] }[] = [
  { title: "TONES", ids: ["CRC", "CHIME", "CCHORD", "CAVALRY", "CRICKET", "CLICK"] },
  {
    title: "WARNINGS",
    ids: ["WINDSHEAR", "PULL_UP", "TERRAIN", "SINK_RATE", "DONT_SINK", "TOO_LOW_GEAR", "TOO_LOW_FLAPS", "TOO_LOW_TERRAIN", "STALL", "SPEED"],
  },
  { title: "TCAS", ids: ["TRAFFIC", "CLIMB", "DESCEND", "CLEAR_OF_CONFLICT"] },
  { title: "CALLOUTS", ids: SOUND_IDS.filter((id) => id.startsWith("RA_") || id === "HUNDRED_ABOVE" || id === "MINIMUM" || id === "RETARD") },
];

/** Monitor overlay: test every aural alert and load your own audio files. */
export function SoundsPanel() {
  const { sys, systems } = useNav();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const custom = new Set(sys.customSounds);

  const test = async (id: SoundId) => {
    const ok = await audioBus.unlock();
    systems.setAudio({ unlocked: ok, muted: false });
    audioBus.setVolume(sys.audio.volume, false);
    audioBus.play(id);
  };

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const r = await audioBus.importFiles(files);
    setMsg(
      `${r.ok.length} ses yüklendi${r.ok.length ? ` (${r.ok.join(", ")})` : ""}.` +
        (r.skipped.length ? ` Tanınmayan dosya: ${r.skipped.join(", ")}` : ""),
    );
    if (input.current) input.current.value = "";
  };

  if (!open) {
    return (
      <button type="button" className="sounds-fab" onClick={() => setOpen(true)}>
        SOUNDS
      </button>
    );
  }

  return (
    <div className="sounds-panel" role="dialog" aria-label="Aural alerts">
      <div className="sounds-head">
        <span>AURAL ALERTS</span>
        <button type="button" className="ecp-btn" onClick={() => setOpen(false)}>
          CLOSE
        </button>
      </div>
      <p className="sounds-help">
        ▶ ile dinle. Kendi ses dosyanı yüklemek için dosyayı yuvanın adıyla kaydet (ör. <b>WINDSHEAR.mp3</b>,{" "}
        <b>PULL_UP.wav</b>) ve aşağıdan seç. Dosyalar yalnızca bu tarayıcıda saklanır, hiçbir yere yüklenmez.
      </p>
      <div className="sounds-actions">
        <input ref={input} type="file" accept="audio/*" multiple hidden onChange={(e) => void onFiles(e.target.files)} />
        <button type="button" className="ecp-btn on" onClick={() => input.current?.click()}>
          LOAD FILES
        </button>
        <button
          type="button"
          className="ecp-btn"
          onClick={() => void audioBus.clearCustom().then(() => setMsg("Yüklenen sesler silindi, sentez sesler kullanılıyor."))}
        >
          CLEAR UPLOADS
        </button>
      </div>
      {msg && <p className="sounds-msg">{msg}</p>}
      <div className="sounds-grid">
        {GROUPS.map((g) => (
          <div key={g.title} className="sounds-group">
            <div className="plate-title">{g.title}</div>
            {g.ids.map((id) => (
              <button key={id} type="button" className="sound-row" onClick={() => void test(id)}>
                <span>▶ {id}</span>
                <span className={custom.has(id) ? "tag custom" : "tag"}>{custom.has(id) ? "FILE" : "SYNTH"}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
