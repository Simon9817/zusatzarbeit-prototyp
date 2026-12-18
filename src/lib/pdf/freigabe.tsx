import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { FreigabeAnsicht } from "@/lib/verarbeitung/zusatz";
import { euro } from "@/lib/domain/geld";

const TINTE = "#1b232d";
const GRAU = "#4b5664";
const LINIE = "#cdd5de";

const s = StyleSheet.create({
  seite: { padding: "16mm 16mm 20mm 16mm", fontFamily: "Helvetica", fontSize: 10, color: TINTE },
  kopf: { flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 3, borderBottomColor: TINTE, paddingBottom: 8 },
  firma: { fontFamily: "Helvetica-Bold", fontSize: 14 },
  klein: { fontSize: 8, color: GRAU },
  titel: { fontFamily: "Helvetica-Bold", fontSize: 20, marginTop: 14 },
  feldname: { fontSize: 7, color: GRAU, letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 2 },
  raster: { flexDirection: "row", borderWidth: 1, borderColor: LINIE, marginTop: 10 },
  zelle: { padding: 6, borderRightWidth: 1, borderRightColor: LINIE },
  abschnitt: { marginTop: 14 },
  ueberschrift: { fontFamily: "Helvetica-Bold", fontSize: 11, marginBottom: 4 },
  zeile: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: LINIE, paddingVertical: 4 },
  name: { width: "35%", color: GRAU },
  wert: { width: "65%" },
  ja: { marginTop: 6, padding: 8, borderLeftWidth: 3, borderLeftColor: "#2f6b3a", backgroundColor: "#eef4ec" },
  nein: { marginTop: 6, padding: 8, borderLeftWidth: 3, borderLeftColor: "#b42318", backgroundColor: "#fbeaea" },
  offen: { marginTop: 6, padding: 8, borderLeftWidth: 3, borderLeftColor: "#c2410c", backgroundColor: "#fbf2dc" },
  fett: { fontFamily: "Helvetica-Bold" },
  logo: { height: 32, maxWidth: 120, objectFit: "contain", marginBottom: 4 },
  fuss: { position: "absolute", bottom: "10mm", left: "16mm", right: "16mm", flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: GRAU, borderTopWidth: 0.5, borderTopColor: LINIE, paddingTop: 4 },
});

export type FreigabePdfDaten = {
  ansicht: FreigabeAnsicht;
  angefragtAm: string | null;
  ohneVorherige: boolean;
  betriebAnschrift: string | null;
  betriebKontakt: string | null;
  logo?: Buffer | null;
  entscheidungen: { entscheidung: "freigegeben" | "abgelehnt"; name: string; kommentar: string | null; vorher: boolean; zeitpunkt: string; hash: string }[];
};

function Zeile({ name, wert }: { name: string; wert: string }) {
  return (
    <View style={s.zeile}>
      <Text style={s.name}>{name}</Text>
      <Text style={s.wert}>{wert}</Text>
    </View>
  );
}

function Freigabe({ d }: { d: FreigabePdfDaten }) {
  const a = d.ansicht;
  return (
    <Document title={`Freigabe ${a.kunde} ${a.titel}`} author={a.betrieb} language="de">
      <Page size="A4" style={s.seite}>
        <View style={s.kopf}>
          <View>
            {d.logo && <Image src={{ data: d.logo, format: "png" }} style={s.logo} />}
            <Text style={s.firma}>{a.betrieb}</Text>
            {d.betriebAnschrift && <Text style={s.klein}>{d.betriebAnschrift}</Text>}
            {d.betriebKontakt && <Text style={s.klein}>{d.betriebKontakt}</Text>}
          </View>
          {d.angefragtAm && <Text style={s.klein}>Angefragt am {d.angefragtAm}</Text>}
        </View>

        <Text style={s.titel}>Freigabe einer Zusatzarbeit</Text>

        <View style={s.raster}>
          <View style={[s.zelle, { flex: 2 }]}>
            <Text style={s.feldname}>Kunde</Text>
            <Text>{a.kunde}</Text>
          </View>
          <View style={[s.zelle, { flex: 3 }]}>
            <Text style={s.feldname}>Baustelle</Text>
            <Text>{a.baustelle}</Text>
            {a.adresse && <Text style={s.klein}>{a.adresse}</Text>}
          </View>
          <View style={[s.zelle, { flex: 1.5, borderRightWidth: 0 }]}>
            <Text style={s.feldname}>Monteur</Text>
            <Text>{a.monteur ?? "–"}</Text>
          </View>
        </View>

        <View style={s.abschnitt}>
          <Text style={s.ueberschrift}>Zusätzliche Arbeit</Text>
          <Zeile name="Arbeit" wert={a.titel} />
          {a.grund && <Zeile name="Warum" wert={a.grund} />}
          <Zeile name="Abrechnung" wert={a.abrechnungsart} />
          <Zeile name="Stundensatz" wert={a.stundensatz_cent !== null ? `${euro(a.stundensatz_cent)} pro Stunde` : "laut Vertrag"} />
          {a.geschaetzte_stunden !== null && (
            <Zeile
              name="Geschätzter Aufwand"
              wert={`ca. ${a.geschaetzte_stunden.toLocaleString("de-DE")} Std.${a.geschaetzte_kosten_cent !== null ? ` (ca. ${euro(a.geschaetzte_kosten_cent)} Arbeitszeit)` : ""}`}
            />
          )}
          {a.material && <Zeile name="Material" wert={a.material} />}
        </View>

        <View style={s.abschnitt}>
          <Text style={s.ueberschrift}>Entscheidung des Kunden</Text>
          {d.entscheidungen.length === 0 && (
            <View style={s.offen}>
              <Text>Noch keine Entscheidung.</Text>
            </View>
          )}
          {d.entscheidungen.map((e, i) => (
            <View key={i} style={e.entscheidung === "freigegeben" ? s.ja : s.nein} wrap={false}>
              <Text style={s.fett}>
                {e.entscheidung === "freigegeben" ? "Freigegeben" : "Abgelehnt"} {e.vorher ? "vor Beginn der Arbeit" : "nachträglich"}
              </Text>
              <Text>
                von {e.name}, {e.zeitpunkt}
              </Text>
              {e.kommentar && <Text>Anmerkung: „{e.kommentar}“</Text>}
              <Text style={s.klein}>Prüfsumme des gezeigten Inhalts: {e.hash}</Text>
            </View>
          ))}
          {d.ohneVorherige && (
            <View style={s.offen}>
              <Text>Diese Arbeit wurde ohne vorherige Freigabe ausgeführt.</Text>
            </View>
          )}
        </View>

        <View style={s.fuss} fixed>
          <Text>Per Link auf dem Handy bestätigt. Der Name wurde vom Kunden selbst eingetragen.</Text>
          <Text render={({ pageNumber, totalPages }) => `Seite ${pageNumber} von ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function freigabePdf(d: FreigabePdfDaten): Promise<Buffer> {
  return renderToBuffer(<Freigabe d={d} />);
}
