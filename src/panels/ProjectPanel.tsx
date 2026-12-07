import type { Draft } from 'immer';
import type { Project, ProjectSettings } from '../model/types';
import { useProject } from '../store/projectStore';
import { Field, NumberInput, Section, Select, TextInput } from './fields';
import { StagesSection } from './StagesSection';

function upSettings(fn: (s: Draft<ProjectSettings>) => void) {
  useProject.getState().mutate((d) => fn(d.settings));
}

export function ProjectPanel() {
  const project = useProject((s) => s.project);
  const s = project.settings;
  return (
    <div className="props">
      <div className="props-title">
        <h3>Projekt</h3>
      </div>
      <Field label="Projektnavn">
        <TextInput value={project.name} onChange={(v) => useProject.getState().mutate((d: Draft<Project>) => void (d.name = v || d.name))} />
      </Field>
      <StagesSection />
      <Section title="Tegning">
        <div className="row2">
          <Field label="Symbolstørrelse" hint="I virkelige mm">
            <NumberInput value={s.symbolSizeMm} unit="mm" min={50} max={2000} onChange={(v) => upSettings((x) => void (x.symbolSizeMm = v ?? 300))} />
          </Field>
          <Field label="Tekststørrelse">
            <NumberInput value={s.textSizeMm} unit="mm" min={20} max={2000} onChange={(v) => upSettings((x) => void (x.textSizeMm = v ?? 200))} />
          </Field>
        </div>
        <Field label="Gitter">
          <Select
            value={s.gridMm}
            options={[10, 25, 50, 100, 250, 500, 1000].map((g) => ({ value: g, label: `${g} mm` }))}
            onChange={(v) => upSettings((x) => void (x.gridMm = v))}
          />
        </Field>
      </Section>
      <Section title="Kabellængder">
        <Field label="Standard rumhøjde">
          <NumberInput value={s.ceilingHeightMm} unit="mm" min={1000} onChange={(v) => upSettings((x) => void (x.ceilingHeightMm = v ?? 2500))} />
        </Field>
        <div className="row2">
          <Field label="Tillæg pr. løs ende" hint="For kabelender uden symbol">
            <NumberInput
              value={s.verticalAllowancePerEndMm}
              unit="mm"
              min={0}
              onChange={(v) => upSettings((x) => void (x.verticalAllowancePerEndMm = v ?? 0))}
            />
          </Field>
          <Field label="Spild/reserve">
            <NumberInput value={s.wastePercent} unit="%" min={0} max={100} onChange={(v) => upSettings((x) => void (x.wastePercent = v ?? 0))} />
          </Field>
        </div>
      </Section>
      <Section title="Forsyning (bruges til dimensionering)">
        <div className="row2">
          <Field label="Jordingssystem">
            <Select
              value={s.supply.system}
              options={(['TN-C-S', 'TN-S', 'TT', 'IT'] as const).map((v) => ({ value: v, label: v }))}
              onChange={(v) => upSettings((x) => void (x.supply.system = v))}
            />
          </Field>
          <Field label="Faser">
            <Select
              value={s.supply.phases}
              options={[
                { value: 1, label: '1-faset' },
                { value: 3, label: '3-faset' },
              ]}
              onChange={(v) => upSettings((x) => void (x.supply.phases = v as 1 | 3))}
            />
          </Field>
        </div>
        <div className="row2">
          <Field label="Stikledningssikring">
            <NumberInput value={s.supply.mainFuseA} unit="A" allowEmpty min={0} onChange={(v) => upSettings((x) => void (x.supply.mainFuseA = v))} />
          </Field>
          <Field label="Spænding (fase-nul)">
            <NumberInput value={s.supply.voltageV} unit="V" min={100} onChange={(v) => upSettings((x) => void (x.supply.voltageV = v ?? 230))} />
          </Field>
        </div>
        <div className="row2">
          <Field label="Ze (forsyning)">
            <NumberInput value={s.supply.zeOhm} unit="Ω" allowEmpty min={0} onChange={(v) => upSettings((x) => void (x.supply.zeOhm = v))} />
          </Field>
          <Field label="Ik ved indgang">
            <NumberInput value={s.supply.ikKa} unit="kA" allowEmpty min={0} onChange={(v) => upSettings((x) => void (x.supply.ikKa = v))} />
          </Field>
        </div>
      </Section>
    </div>
  );
}
