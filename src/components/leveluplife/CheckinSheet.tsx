import { useState } from "react";
import type { Checkin } from "@/lib/leveluplife/types";
import { Button } from "@/components/ui/button";
import { ArrowUpRight, BatteryMedium, Clock3, Activity, Armchair, Waves, type LucideIcon } from "lucide-react";
import studioPhoto from "@/assets/exercise-library/hinge_rdl_db/step-0.webp";

interface Props {
  initialSitting: number;
  onSubmit: (c: Checkin, sittingHours: number) => void;
}

const TIMES: Checkin["timeMin"][] = [5, 10, 20, 40];
const ENERGY: Checkin["energy"][] = ["low", "med", "high"];
const STRESS: Checkin["stress"][] = ["low", "med", "high"];

export function CheckinSheet({ initialSitting, onSubmit }: Props) {
  const [energy, setEnergy] = useState<Checkin["energy"]>("med");
  const [timeMin, setTimeMin] = useState<Checkin["timeMin"]>(20);
  const [sore, setSore] = useState(false);
  const [stress, setStress] = useState<Checkin["stress"]>("low");
  const [sit, setSit] = useState(initialSitting);

  return (
    <section className="session-checkin">
      <header className="session-cover">
        <img src={studioPhoto} alt="" />
        <div className="session-cover-copy">
          <p>Daily check-in</p>
          <h1>Build your <em>session.</em></h1>
          <span>Your energy, time, and recovery shape today’s workout.</span>
        </div>
      </header>
      <div className="session-controls">
        <Row label="Energy" icon={BatteryMedium}>
          <Seg options={ENERGY} value={energy} onChange={setEnergy} />
        </Row>
        <Row label="Time available" icon={Clock3}>
          <Seg
            options={TIMES}
            value={timeMin}
            onChange={setTimeMin}
            renderLabel={(v) => `${v} min`}
          />
        </Row>
        <Row label="Soreness" icon={Activity}>
          <Seg
            options={[false, true] as const}
            value={sore}
            onChange={setSore}
            renderLabel={(v) => (v ? "Yes" : "No")}
          />
        </Row>
        <Row label="Stress" icon={Waves}>
          <Seg options={STRESS} value={stress} onChange={setStress} />
        </Row>
        <Row label={`Time seated today · ${sit} h`} icon={Armchair}>
          <input
            aria-label="Hours seated today"
            type="range"
            min={0}
            max={12}
            value={sit}
            onChange={(e) => setSit(Number(e.target.value))}
            className="w-full accent-[var(--cyan-glow)]"
          />
        </Row>


      <Button
        onClick={() =>
          onSubmit({ date: "", energy, timeMin, sore, stress }, sit)
        }
        className="session-submit"
      >
        Generate my protocol <ArrowUpRight aria-hidden="true" />
      </Button>
      </div>
    </section>
  );
}

function Row({ label, icon: Icon, children }: { label: string; icon: LucideIcon; children: React.ReactNode }) {
  return (
    <fieldset className="session-field">
      <legend><Icon size={16} aria-hidden="true" />{label}</legend>
      {children}
    </fieldset>
  );
}

function Seg<T>({
  options,
  value,
  onChange,
  renderLabel,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  renderLabel?: (v: T) => string;
}) {
  return (
    <div className="session-options">
      {options.map((o, i) => {
        const active = o === value;
        return (
          <button
            key={i}
            onClick={() => onChange(o)}
            aria-pressed={active}
          >
            {renderLabel ? renderLabel(o) : String(o)}
          </button>
        );
      })}
    </div>
  );
}
