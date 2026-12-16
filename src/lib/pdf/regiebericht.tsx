import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { BerichtInhalt } from "@/lib/verarbeitung/bericht";
import { datumDeutsch, minutenAlsDezimal } from "@/lib/domain/zeit";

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
  tabKopf: { flexDirection: "row", borderBottomWidth: 1.5, borderBottomColor: TINTE, paddingBottom: 3 },
  tabZeile: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: LINIE, paddingVertical: 4 },
  summe: { flexDirection: "row", borderTopWidth: 1.5, borderTopColor: TINTE, paddingTop: 4, fontFamily: "Helvetica-Bold" },
  rechts: { textAlign: "right" },
  hinweis: { marginTop: 6, padding: 6, backgroundColor: "#fbf2dc", fontSize: 9 },
  unterschrift: { flexDirection: "row", marginTop: 26, gap: 20 },
  unterschriftFeld: { flex: 1, justifyContent: "flex-end" },
  unterschriftLinie: { borderTopWidth: 1, borderTopColor: TINTE, paddingTop: 3 },
  unterschriftBild: { height: 46, objectFit: "contain", objectPosition: "left bottom", marginBottom: 2 },
  freigabe: { marginTop: 6, padding: 7, borderLeftWidth: 3, borderLeftColor: "#2f6b3a", backgroundColor: "#eef4ec" },
  ohneFreigabe: { marginTop: 6, padding: 7, borderLeftWidth: 3, borderLeftColor: "#c2410c", backgroundColor: "#fbeee6" },
  fotos: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  foto: { width: "48%", height: 120, objectFit: "cover", borderWidth: 0.5, borderColor: LINIE },
  logo: { height: 32, maxWidth: 120, objectFit: "contain", marginBottom: 4 },
  fuss: { position: "absolute", bottom: "10mm", left: "16mm", right: "16mm", flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: GRAU, borderTopWidth: 0.5, borderTopColor: LINIE, paddingTop: 4 },
});

export type PdfDaten = {
  inhalt: BerichtInhalt;
  version: number;
  hash: string;
  betriebAnschrift: string | null;
  betriebKontakt: string | null;
  logo?: Buffer | null;
  fotos?: Buffer[];
  freigabe?: { titel: string; ohneVorherige: boolean; eintraege: { text: string }[] } | null;
  unterschrift: { name: string; zeitpunkt: string; bild?: Buffer | null; hash?: string } | null;
};

function Regiebericht({ d }: { d: PdfDaten }) {
  const i = d.inhalt;
  return (
    <Document title={`${i.art === "tages" ? "Tagesbericht" : "Regiebericht"} ${i.kunde} ${datumDeutsch(i.datum)}`} author={i.betrieb} language="de">
      <Page size="A4" style={s.seite}>
        <View style={s.kopf}>
          <View>
            {d.logo && <Image src={{ data: d.logo, format: "png" }} style={s.logo} />}
            <Text style={s.firma}>{i.betrieb}</Text>
            {d.betriebAnschrift && <Text style={s.klein}>{d.betriebAnschrift}</Text>}
            {d.betriebKontakt && <Text style={s.klein}>{d.betriebKontakt}</Text>}
          </View>
          <View>
            <Text style={[s.klein, s.rechts]}>Version {d.version}</Text>
            <Text style={[s.klein, s.rechts]}>{datumDeutsch(i.datum)}</Text>
          </View>
        </View>

        <Text style={s.titel}>{i.art === "regie" ? "Regiebericht" : "Tagesbericht"}</Text>

        <View style={s.raster}>
          <View style={[s.zelle, { flex: 2 }]}>
            <Text style={s.feldname}>Kunde</Text>
            <Text>{i.kunde}</Text>
          </View>
          <View style={[s.zelle, { flex: 3 }]}>
            <Text style={s.feldname}>Baustelle</Text>
            <Text>{i.baustelle}</Text>
            {i.adresse && <Text style={s.klein}>{i.adresse}</Text>}
          </View>
          <View style={[s.zelle, { flex: 1.3 }]}>
            <Text style={s.feldname}>Datum</Text>
            <Text>{datumDeutsch(i.datum)}</Text>
          </View>
          <View style={[s.zelle, { flex: 1.7, borderRightWidth: 0 }]}>
            <Text style={s.feldname}>Monteur</Text>
            <Text>{i.monteur ?? "–"}</Text>
          </View>
        </View>

        <View style={s.abschnitt}>
          <Text style={s.ueberschrift}>Ausgeführte Arbeit</Text>
          <Text>{i.taetigkeit ?? "–"}</Text>
          {i.behinderung && <Text style={s.hinweis}>Behinderung: {i.behinderung}</Text>}
          {d.freigabe && (
            <View style={d.freigabe.ohneVorherige ? s.ohneFreigabe : s.freigabe}>
              <Text style={{ fontFamily: "Helvetica-Bold" }}>
                {d.freigabe.ohneVorherige ? "Ohne vorherige Freigabe des Kunden ausgeführt" : "Zusatzarbeit vom Kunden vor Beginn freigegeben"}
              </Text>
              <Text>{d.freigabe.titel}</Text>
              {d.freigabe.eintraege.map((e, n) => (
                <Text key={n} style={s.klein}>
                  {e.text}
                </Text>
              ))}
            </View>
          )}
        </View>

        <View style={s.abschnitt}>
          <Text style={s.ueberschrift}>Arbeitszeit</Text>
          <View style={s.tabKopf}>
            <Text style={[s.feldname, { flex: 3 }]}>Person</Text>
            <Text style={[s.feldname, { flex: 2 }]}>Von – Bis</Text>
            <Text style={[s.feldname, { flex: 1.5 }]}>Pause</Text>
            <Text style={[s.feldname, s.rechts, { flex: 1.5 }]}>Stunden</Text>
          </View>
          {i.stunden.map((z, n) => (
            <View key={n} style={s.tabZeile}>
              <Text style={{ flex: 3 }}>{z.name ?? "–"}</Text>
              <Text style={{ flex: 2 }}>{z.von && z.bis ? `${z.von} – ${z.bis}` : "–"}</Text>
              <Text style={{ flex: 1.5 }}>{z.pause_minuten ? `${z.pause_minuten} Min.` : "–"}</Text>
              <Text style={[s.rechts, { flex: 1.5 }]}>{minutenAlsDezimal(z.dauer_minuten)}</Text>
            </View>
          ))}
          <View style={s.summe}>
            <Text style={{ flex: 6.5 }}>Summe</Text>
            <Text style={[s.rechts, { flex: 1.5 }]}>{minutenAlsDezimal(i.summe_minuten)}</Text>
          </View>
        </View>

        <View style={s.abschnitt}>
          <Text style={s.ueberschrift}>Material</Text>
          {i.material.length ? (
            <>
              <View style={s.tabKopf}>
                <Text style={[s.feldname, { flex: 6 }]}>Bezeichnung</Text>
                <Text style={[s.feldname, s.rechts, { flex: 2 }]}>Menge</Text>
              </View>
              {i.material.map((m, n) => (
                <View key={n} style={s.tabZeile}>
                  <Text style={{ flex: 6 }}>{m.bezeichnung}</Text>
                  <Text style={[s.rechts, { flex: 2 }]}>
                    {m.menge === null ? "?" : m.menge.toLocaleString("de-DE")} {m.einheit ?? ""}
                  </Text>
                </View>
              ))}
            </>
          ) : (
            <Text>{i.material_keins ? "Kein Material verbaut." : "–"}</Text>
          )}
        </View>

        {d.fotos && d.fotos.length > 0 && (
          <View style={s.abschnitt} wrap={false}>
            <Text style={s.ueberschrift}>Fotos ({d.fotos.length})</Text>
            <View style={s.fotos}>
              {d.fotos.map((f, n) => (
                <Image key={n} src={{ data: f, format: "jpg" }} style={s.foto} />
              ))}
            </View>
          </View>
        )}

        <View style={s.unterschrift} wrap={false}>
          <View style={s.unterschriftFeld}>
            <View style={s.unterschriftLinie}>
              <Text style={s.feldname}>Monteur</Text>
              <Text>{i.monteur ?? ""}</Text>
              <Text style={s.klein}>bestätigt per Nachricht</Text>
            </View>
          </View>
          <View style={s.unterschriftFeld}>
            {d.unterschrift?.bild && <Image src={{ data: d.unterschrift.bild, format: "png" }} style={s.unterschriftBild} />}
            <View style={s.unterschriftLinie}>
              <Text style={s.feldname}>Kunde</Text>
              <Text>{d.unterschrift ? d.unterschrift.name : "Noch nicht unterschrieben"}</Text>
              <Text style={s.klein}>{d.unterschrift ? `${d.unterschrift.zeitpunkt} · für Version ${d.version}` : " "}</Text>
            </View>
          </View>
        </View>

        <View style={s.fuss} fixed>
          <Text>
            Version {d.version} · Prüfsumme {d.hash.slice(0, 16)}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `Seite ${pageNumber} von ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function regieberichtPdf(d: PdfDaten): Promise<Buffer> {
  return renderToBuffer(<Regiebericht d={d} />);
}
