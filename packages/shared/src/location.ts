/**
 * Where someone lives, nationwide (ADR 0021): a state (36 + FCT) and, optionally, a broad city or
 * area inside it. Deliberately coarse so a location never pinpoints anyone — never an address.
 */
export const NIGERIAN_STATES = {
  ABIA: 'Abia',
  ADAMAWA: 'Adamawa',
  AKWA_IBOM: 'Akwa Ibom',
  ANAMBRA: 'Anambra',
  BAUCHI: 'Bauchi',
  BAYELSA: 'Bayelsa',
  BENUE: 'Benue',
  BORNO: 'Borno',
  CROSS_RIVER: 'Cross River',
  DELTA: 'Delta',
  EBONYI: 'Ebonyi',
  EDO: 'Edo',
  EKITI: 'Ekiti',
  ENUGU: 'Enugu',
  FCT: 'FCT (Abuja)',
  GOMBE: 'Gombe',
  IMO: 'Imo',
  JIGAWA: 'Jigawa',
  KADUNA: 'Kaduna',
  KANO: 'Kano',
  KATSINA: 'Katsina',
  KEBBI: 'Kebbi',
  KOGI: 'Kogi',
  KWARA: 'Kwara',
  LAGOS: 'Lagos',
  NASARAWA: 'Nasarawa',
  NIGER: 'Niger',
  OGUN: 'Ogun',
  ONDO: 'Ondo',
  OSUN: 'Osun',
  OYO: 'Oyo',
  PLATEAU: 'Plateau',
  RIVERS: 'Rivers',
  SOKOTO: 'Sokoto',
  TARABA: 'Taraba',
  YOBE: 'Yobe',
  ZAMFARA: 'Zamfara',
} as const;
export type NigerianState = keyof typeof NIGERIAN_STATES;

/**
 * Broad cities/areas, each inside one state. The Lagos keys predate ADR 0021 and are kept
 * verbatim so existing records stay valid. A state with no listed city is still fine: the city
 * is optional ("elsewhere in the state").
 */
export const CITIES = {
  // Lagos (original pilot areas)
  IKOYI_VI_ISLAND: { state: 'LAGOS', label: 'Ikoyi, Victoria Island & Lagos Island' },
  LEKKI_AJAH: { state: 'LAGOS', label: 'Lekki, Ajah & Ibeju-Lekki' },
  IKEJA_MARYLAND: { state: 'LAGOS', label: 'Ikeja, Maryland & Ogba' },
  YABA_SURULERE: { state: 'LAGOS', label: 'Yaba, Surulere & Ebute Metta' },
  GBAGADA_MAGODO_KETU: { state: 'LAGOS', label: 'Gbagada, Magodo & Ketu' },
  FESTAC_APAPA_AMUWO: { state: 'LAGOS', label: 'Festac, Apapa & Amuwo-Odofin' },
  IKORODU: { state: 'LAGOS', label: 'Ikorodu' },
  ALIMOSHO_EGBEDA: { state: 'LAGOS', label: 'Alimosho, Egbeda & Ikotun' },
  // FCT
  ABUJA_CENTRAL: { state: 'FCT', label: 'Central Abuja (Garki, Wuse, Maitama, Asokoro)' },
  ABUJA_GWARINPA_KUBWA: { state: 'FCT', label: 'Gwarinpa, Kubwa & Dutse' },
  ABUJA_LUGBE_AIRPORT: { state: 'FCT', label: 'Lugbe, Gwagwalada & Airport Road' },
  ABUJA_KARU_NYANYA: { state: 'FCT', label: 'Karu, Nyanya & Lokogoma' },
  // South-South
  PORT_HARCOURT: { state: 'RIVERS', label: 'Port Harcourt' },
  OBIO_AKPOR: { state: 'RIVERS', label: 'Obio-Akpor & Rumuokoro' },
  BENIN_CITY: { state: 'EDO', label: 'Benin City' },
  WARRI: { state: 'DELTA', label: 'Warri & Effurun' },
  ASABA: { state: 'DELTA', label: 'Asaba' },
  UYO: { state: 'AKWA_IBOM', label: 'Uyo' },
  CALABAR: { state: 'CROSS_RIVER', label: 'Calabar' },
  YENAGOA: { state: 'BAYELSA', label: 'Yenagoa' },
  // South-East
  ENUGU_CITY: { state: 'ENUGU', label: 'Enugu city' },
  NSUKKA: { state: 'ENUGU', label: 'Nsukka' },
  OWERRI: { state: 'IMO', label: 'Owerri' },
  ONITSHA: { state: 'ANAMBRA', label: 'Onitsha' },
  AWKA: { state: 'ANAMBRA', label: 'Awka' },
  ABA: { state: 'ABIA', label: 'Aba' },
  UMUAHIA: { state: 'ABIA', label: 'Umuahia' },
  ABAKALIKI: { state: 'EBONYI', label: 'Abakaliki' },
  // South-West (outside Lagos)
  IBADAN: { state: 'OYO', label: 'Ibadan' },
  OGBOMOSO: { state: 'OYO', label: 'Ogbomoso' },
  ABEOKUTA: { state: 'OGUN', label: 'Abeokuta' },
  OGUN_LAGOS_BORDER: { state: 'OGUN', label: 'Ota, Mowe, Ibafo & Sango' },
  AKURE: { state: 'ONDO', label: 'Akure' },
  OSOGBO: { state: 'OSUN', label: 'Osogbo' },
  ILE_IFE: { state: 'OSUN', label: 'Ile-Ife' },
  ADO_EKITI: { state: 'EKITI', label: 'Ado-Ekiti' },
  // North-Central
  ILORIN: { state: 'KWARA', label: 'Ilorin' },
  JOS: { state: 'PLATEAU', label: 'Jos' },
  LAFIA: { state: 'NASARAWA', label: 'Lafia' },
  KEFFI_MARARABA: { state: 'NASARAWA', label: 'Keffi, Masaka & Mararaba' },
  MAKURDI: { state: 'BENUE', label: 'Makurdi' },
  LOKOJA: { state: 'KOGI', label: 'Lokoja' },
  MINNA: { state: 'NIGER', label: 'Minna' },
  // North-West
  KANO_CITY: { state: 'KANO', label: 'Kano city' },
  KADUNA_CITY: { state: 'KADUNA', label: 'Kaduna city' },
  ZARIA: { state: 'KADUNA', label: 'Zaria' },
  KATSINA_CITY: { state: 'KATSINA', label: 'Katsina city' },
  SOKOTO_CITY: { state: 'SOKOTO', label: 'Sokoto city' },
  BIRNIN_KEBBI: { state: 'KEBBI', label: 'Birnin Kebbi' },
  GUSAU: { state: 'ZAMFARA', label: 'Gusau' },
  DUTSE: { state: 'JIGAWA', label: 'Dutse' },
  // North-East
  MAIDUGURI: { state: 'BORNO', label: 'Maiduguri' },
  YOLA: { state: 'ADAMAWA', label: 'Yola' },
  BAUCHI_CITY: { state: 'BAUCHI', label: 'Bauchi city' },
  GOMBE_CITY: { state: 'GOMBE', label: 'Gombe city' },
  JALINGO: { state: 'TARABA', label: 'Jalingo' },
  DAMATURU: { state: 'YOBE', label: 'Damaturu' },
} as const satisfies Record<string, { state: NigerianState; label: string }>;
export type City = keyof typeof CITIES;

export const CITY_KEYS = Object.keys(CITIES) as City[];
export const STATE_KEYS = Object.keys(NIGERIAN_STATES) as NigerianState[];

export function stateOf(city: City): NigerianState {
  return CITIES[city].state;
}

export function citiesIn(state: NigerianState): City[] {
  return CITY_KEYS.filter((c) => CITIES[c].state === state);
}

/** "Yaba, Surulere & Ebute Metta, Lagos" or "Kano" (state only). */
export function locationLabel(state: NigerianState, city: City | null): string {
  return city ? `${CITIES[city].label}, ${NIGERIAN_STATES[state]}` : NIGERIAN_STATES[state];
}

/**
 * A partner-location preference, checked one way. `states` empty = anywhere in Nigeria.
 * Cities narrow only their own state: picking "Lekki" under Lagos and nothing under Ogun means
 * Lekki for Lagos and anywhere in Ogun.
 */
export function locationAccepted(
  pref: { states: readonly NigerianState[]; cities: readonly City[] },
  other: { state: NigerianState; city: City | null },
): boolean {
  if (pref.states.length > 0 && !pref.states.includes(other.state)) return false;
  const narrowed = pref.cities.filter((c) => CITIES[c].state === other.state);
  return narrowed.length === 0 || (other.city !== null && narrowed.includes(other.city));
}
