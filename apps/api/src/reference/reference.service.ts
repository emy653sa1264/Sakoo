import { Injectable } from '@nestjs/common';
import { readFileSync } from 'node:fs';

export interface NamedItem {
  id: string;
  name: string;
}
interface RawProvince {
  id: string;
  name: string;
  cities: [string, string][];
}

const load = <T>(file: string): T => JSON.parse(readFileSync(new URL(`./data/${file}`, import.meta.url), 'utf8'));

/** Static reference data (provinces, cities, disciplines), loaded once. City ids are `<provinceId>-<citySlug>`. */
@Injectable()
export class ReferenceService {
  readonly provinces: NamedItem[];
  readonly disciplines: NamedItem[] = load<NamedItem[]>('disciplines.json');
  private readonly citiesByProvince = new Map<string, NamedItem[]>();
  private readonly cityNames = new Map<string, string>();
  private readonly disciplineNames = new Map(this.disciplines.map((d) => [d.id, d.name]));
  private readonly provinceNames: Map<string, string>;

  constructor() {
    const raw = load<RawProvince[]>('provinces.json');
    this.provinces = raw.map(({ id, name }) => ({ id, name }));
    this.provinceNames = new Map(this.provinces.map((p) => [p.id, p.name]));
    for (const p of raw) {
      const cities = p.cities.map(([slug, name]) => ({ id: `${p.id}-${slug}`, name }));
      this.citiesByProvince.set(p.id, cities);
      cities.forEach((c) => this.cityNames.set(c.id, c.name));
    }
  }

  citiesOf(provinceId: string): NamedItem[] | undefined {
    return this.citiesByProvince.get(provinceId);
  }

  isValidCity(provinceId: string, cityId: string): boolean {
    return !!this.citiesByProvince.get(provinceId)?.some((c) => c.id === cityId);
  }

  isValidDiscipline(id: string): boolean {
    return this.disciplineNames.has(id);
  }

  cityName(id: string): string | undefined {
    return this.cityNames.get(id);
  }

  provinceName(id: string): string | undefined {
    return this.provinceNames.get(id);
  }

  disciplineName(id: string): string | undefined {
    return this.disciplineNames.get(id);
  }
}
