// Phone numbers for churches in any country: each country's dialling code (kept here in the code:
// free, no service), saving numbers in full international form ("+256 700 000 103"), and showing
// them nicely spaced. A number saved without a code takes its church's own country code.
import { COUNTRIES } from "@/lib/porch/countries";

/** Each country's dialling code, by the names in countries.ts. */
export const DIAL: Record<string, string> = {
  Afghanistan: "93", Albania: "355", Algeria: "213", Andorra: "376", Angola: "244", "Antigua and Barbuda": "1", Argentina: "54",
  Armenia: "374", Australia: "61", Austria: "43", Azerbaijan: "994", Bahamas: "1", Bahrain: "973", Bangladesh: "880", Barbados: "1",
  Belarus: "375", Belgium: "32", Belize: "501", Benin: "229", Bhutan: "975", Bolivia: "591", "Bosnia and Herzegovina": "387",
  Botswana: "267", Brazil: "55", Brunei: "673", Bulgaria: "359", "Burkina Faso": "226", Burundi: "257", "Cabo Verde": "238",
  Cambodia: "855", Cameroon: "237", Canada: "1", "Central African Republic": "236", Chad: "235", Chile: "56", China: "86",
  Colombia: "57", Comoros: "269", "Congo (Brazzaville)": "242", "Congo (DR)": "243", "Costa Rica": "506", "Côte d'Ivoire": "225",
  Croatia: "385", Cuba: "53", Cyprus: "357", Czechia: "420", Denmark: "45", Djibouti: "253", Dominica: "1", "Dominican Republic": "1",
  Ecuador: "593", Egypt: "20", "El Salvador": "503", "Equatorial Guinea": "240", Eritrea: "291", Estonia: "372", Eswatini: "268",
  Ethiopia: "251", Fiji: "679", Finland: "358", France: "33", Gabon: "241", Gambia: "220", Georgia: "995", Germany: "49", Ghana: "233",
  Greece: "30", Grenada: "1", Guatemala: "502", Guinea: "224", "Guinea-Bissau": "245", Guyana: "592", Haiti: "509", Honduras: "504",
  Hungary: "36", Iceland: "354", India: "91", Indonesia: "62", Iran: "98", Iraq: "964", Ireland: "353", Israel: "972", Italy: "39",
  Jamaica: "1", Japan: "81", Jordan: "962", Kazakhstan: "7", Kenya: "254", Kiribati: "686", Kosovo: "383", Kuwait: "965",
  Kyrgyzstan: "996", Laos: "856", Latvia: "371", Lebanon: "961", Lesotho: "266", Liberia: "231", Libya: "218", Liechtenstein: "423",
  Lithuania: "370", Luxembourg: "352", Madagascar: "261", Malawi: "265", Malaysia: "60", Maldives: "960", Mali: "223", Malta: "356",
  "Marshall Islands": "692", Mauritania: "222", Mauritius: "230", Mexico: "52", Micronesia: "691", Moldova: "373", Monaco: "377",
  Mongolia: "976", Montenegro: "382", Morocco: "212", Mozambique: "258", Myanmar: "95", Namibia: "264", Nauru: "674", Nepal: "977",
  Netherlands: "31", "New Zealand": "64", Nicaragua: "505", Niger: "227", Nigeria: "234", "North Korea": "850", "North Macedonia": "389",
  Norway: "47", Oman: "968", Pakistan: "92", Palau: "680", Palestine: "970", Panama: "507", "Papua New Guinea": "675", Paraguay: "595",
  Peru: "51", Philippines: "63", Poland: "48", Portugal: "351", Qatar: "974", Romania: "40", Russia: "7", Rwanda: "250",
  "Saint Kitts and Nevis": "1", "Saint Lucia": "1", "Saint Vincent and the Grenadines": "1", Samoa: "685", "San Marino": "378",
  "São Tomé and Príncipe": "239", "Saudi Arabia": "966", Senegal: "221", Serbia: "381", Seychelles: "248", "Sierra Leone": "232",
  Singapore: "65", Slovakia: "421", Slovenia: "386", "Solomon Islands": "677", Somalia: "252", "South Africa": "27", "South Korea": "82",
  "South Sudan": "211", Spain: "34", "Sri Lanka": "94", Sudan: "249", Suriname: "597", Sweden: "46", Switzerland: "41", Syria: "963",
  Taiwan: "886", Tajikistan: "992", Tanzania: "255", Thailand: "66", "Timor-Leste": "670", Togo: "228", Tonga: "676",
  "Trinidad and Tobago": "1", Tunisia: "216", Türkiye: "90", Turkmenistan: "993", Tuvalu: "688", Uganda: "256", Ukraine: "380",
  "United Arab Emirates": "971", "United Kingdom": "44", "United States": "1", Uruguay: "598", Uzbekistan: "998", Vanuatu: "678",
  "Vatican City": "39", Venezuela: "58", Vietnam: "84", Yemen: "967", Zambia: "260", Zimbabwe: "263",
};

/** The picker's list: every country with its code, in the order of countries.ts. */
export const DIAL_CHOICES: { country: string; code: string }[] = COUNTRIES.filter((name) => DIAL[name]).map((name) => ({ country: name, code: DIAL[name] }));

/** Every code, longest first, to tell where the country code ends in "+256700000103". */
const CODES = [...new Set(Object.values(DIAL))].sort((a, b) => b.length - a.length);

/** A country's code with "+" ("+256"), or "" when the country isn't known. */
export function dialFor(country: string | null | undefined): string {
  const code = country ? DIAL[country] : "";
  return code ? `+${code}` : "";
}

/** "+256700000103" → { code: "256", national: "700000103" }; null when it doesn't start with a known code. */
export function splitInternational(digitsWithPlus: string): { code: string; national: string } | null {
  const digits = digitsWithPlus.replace(/\D/g, "");
  const code = CODES.find((c) => digits.startsWith(c) && digits.length - c.length >= 4);
  return code ? { code, national: digits.slice(code.length) } : null;
}

/** The national part in groups of three, the last group up to four: 700 000 103, 555 123 4567. */
function groupNational(national: string): string {
  const n = national.length;
  if (n <= 4) return national;
  if (n === 8) return `${national.slice(0, 4)} ${national.slice(4)}`;
  const groups: string[] = [];
  let i = 0;
  while (n - i > 4) {
    const left = n - i;
    groups.push(national.slice(i, i + (left === 5 ? 2 : 3)));
    i += left === 5 ? 2 : 3;
  }
  groups.push(national.slice(i));
  return groups.join(" ");
}

/**
 * A number as typed, made full and international: "0700 000103" with the church's "+256" →
 * "+256 700 000 103". "00256…" and "256…" (long enough) count as already international.
 * When the country isn't known and there's no code, the number is only tidied.
 */
export function fullPhone(raw: string, fallbackDial = ""): string {
  const typed = (raw ?? "").trim();
  if (!typed) return "";
  let digits = typed.replace(/\D/g, "");
  if (!digits) return typed;
  let international = typed.startsWith("+");
  if (!international && digits.startsWith("00")) {
    digits = digits.slice(2);
    international = true;
  }
  const home = fallbackDial.replace(/\D/g, "");
  if (!international && home && digits.startsWith(home) && digits.length - home.length >= 8) international = true;
  if (international) {
    const split = splitInternational(digits);
    return split ? `+${split.code} ${groupNational(split.national)}` : `+${digits}`;
  }
  if (!home) return groupNational(digits);
  // The national number without its leading 0 (the "trunk" 0 people dial at home).
  const national = digits.replace(/^0+/, "");
  return `+${home} ${groupNational(national)}`;
}

/** A saved number nicely spaced for showing; a number saved without a code takes the church's. */
export function showPhone(saved: string, fallbackDial = ""): string {
  return saved ? fullPhone(saved, fallbackDial) : "";
}

/** The digits for tel: and wa.me links ("256700000103"), or "" without a country code. */
export function phoneDigits(saved: string, fallbackDial = ""): string {
  const full = fullPhone(saved, fallbackDial);
  return full.startsWith("+") ? full.replace(/\D/g, "") : "";
}

/** For the picker: which country a saved number's code belongs to (the church's own first). */
export function pickerParts(saved: string, homeCountry: string): { country: string; national: string } {
  const home = DIAL[homeCountry] ? homeCountry : "";
  const full = fullPhone(saved, dialFor(home));
  if (!full.startsWith("+")) return { country: home, national: saved };
  const split = splitInternational(full);
  if (!split) return { country: home, national: full };
  const country = home && DIAL[home] === split.code ? home : (DIAL_CHOICES.find((c) => c.code === split.code)?.country ?? home);
  return { country, national: groupNational(split.national) };
}
