import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { BaustellenGruppe } from "@/lib/export/daten";
import { datumDeutsch } from "@/lib/domain/zeit";

const TINTE = "#1b232d";
const GRAU = "#4b5664";
const LINIE = "#cdd5de";

const s = StyleSheet.create({
  seite: { padding: "16mm 16mm 20mm 16mm", fontFamily: "Helvetica", fontSize: 10, color: TINTE },
  kopf: { flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 3, borderBottomColor: TINTE, paddingBottom: 8 },
  firma: { fontFamily: "Helvetica-Bold", fontSize: 14 },
  klein: { fontSize: 8, color: GRAU },
  logo: { height: 32, maxWidth: 120, objectFit: "contain", marginBottom: 4 },
  entwurf: { marginTop: 10, padding: 8, borderWidth: 1.5, borderColor: "#c2410c", color: "#c2410c", fontFamily: "Helvetica-Bold", fontSize: 9 },
  titel: { fontFamily: "Helvetica-Bold", fontSize: 18, marginTop: 12 },
  empfaenger: { marginTop: 10 },
  tabKopf: { flexDirection: "row", borderBottomWidth: 1.5, borderBottomColor: TINTE, paddingBottom: 3, marginTop: 14, fontFamily: "Helvetica-Bold", fontSize: 9 },
  zeile: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: LINIE, paddingVertical: 4 },
  summe: { flexDirection: "row", borderTopWidth: 1.5, borderTopColor: TINTE, paddingTop: 4, marginTop: 2, fontFamily: "Helvetica-Bold" },
  rechts: { textAlign: "right" },
  hinweis: { marginTop: 6, fontSize: 8, color: GRAU },
  fehlt: { color: "#c2410c" },
  fuss: { position: "absolute", bottom: "10mm", left: "16mm", right: "16mm", fontSize: 7, color: GRAU, borderTopWidth: 0.5, borderTopColor: LINIE, paddingTop: 4 },
});

const SPALTEN = { text: { flex: 1 }, menge: { width: 60 }, einheit: { width: 42 }, preis: { width: 66 }, betrag: { width: 72 } };
const euro = (c: number | null) => (c === null ? "–" : (c / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" }));
const zahl = (n: number) => n.toLocaleString("de-DE", { maximumFractionDigits: 2 });

type Position = { text: string; menge: number | null; einheit: string; einzelCent: number | null; betragCent: number | null };

/** Fasst Stunden je Person und Satz sowie Material je Artikel zusammen. */
export function positionen(g: BaustellenGruppe): Position[] {
  const stunden = new Map<string, { name: string; min: number; satz: number | null; tage: Set<string> }>();
  const material = new Map<string, Position>();
  for (const p of g.posten) {
    if (p.typ === "Stunden") {
      const k = `${p.mitarbeiter ?? "?"}|${p.einzelCent ?? ""}`;
      const e = stunden.get(k) ?? { name: p.mitarbeiter ?? "ohne Namen", min: 0, satz: p.einzelCent, tage: new Set<string>() };
      e.min += p.minuten ?? 0;
      e.tage.add(datumDeutsch(p.datum));
      stunden.set(k, e);
    } else {
      const k = `${p.material}|${p.einheit ?? ""}|${p.einzelCent ?? ""}`;
      const e = material.get(k) ?? { text: p.artikelnummer ? `${p.material} (Art.-Nr. ${p.artikelnummer})` : p.material!, menge: 0, einheit: p.einheit ?? "", einzelCent: p.einzelCent, betragCent: 0 };
      e.menge = p.menge === null || p.menge === undefined || e.menge === null ? null : e.menge + p.menge;
      e.betragCent = e.menge === null || e.einzelCent === null ? null : Math.round(e.menge * e.einzelCent);
      material.set(k, e);
    }
  }
  return [
    ...[...stunden.values()].map((e) => {
      const std = Math.round((e.min / 60) * 100) / 100;
      return {
        text: `Arbeitszeit ${e.name} (${[...e.tage].join(", ")})`,
        menge: std,
        einheit: "Std.",
        einzelCent: e.satz,
        betragCent: e.satz === null ? null : Math.round((e.satz * e.min) / 60),
      };
    }),
    ...material.values(),
  ];
}

export type RechnungKopf = { betrieb: string; anschrift: string | null; kontakt: string | null; logo: Buffer | null; erstellt: string };

function Entwurf({ kopf, gruppen }: { kopf: RechnungKopf; gruppen: BaustellenGruppe[] }) {
  return (
    <Document title={`Rechnungsentwurf ${kopf.betrieb}`} author={kopf.betrieb} language="de">
      {gruppen.map((g) => {
        const pos = positionen(g);
        const summe = pos.reduce((a, p) => a + (p.betragCent ?? 0), 0);
        const unvollstaendig = pos.some((p) => p.betragCent === null);
        const berichte = [...new Map(g.posten.map((p) => [p.berichtId, p])).values()];
        return (
          <Page key={g.baustelleId} size="A4" style={s.seite}>
            <View style={s.kopf}>
              <View>
                {kopf.logo && <Image src={{ data: kopf.logo, format: "png" }} style={s.logo} />}
                <Text style={s.firma}>{kopf.betrieb}</Text>
                {kopf.anschrift && <Text style={s.klein}>{kopf.anschrift}</Text>}
                {kopf.kontakt && <Text style={s.klein}>{kopf.kontakt}</Text>}
              </View>
              <Text style={s.klein}>Erstellt {kopf.erstellt}</Text>
            </View>
            <Text style={s.entwurf}>
              ENTWURF, KEINE RECHNUNG. Ohne Umsatzsteuer, Rechnungsnummer und Pflichtangaben. Nur als Vorlage zum Übertragen in Ihre Rechnungs- oder Handwerkersoftware.
            </Text>
            <View style={s.empfaenger}>
              <Text style={{ fontFamily: "Helvetica-Bold" }}>{g.kunde}</Text>
              {g.kundeAnschrift && <Text>{g.kundeAnschrift}</Text>}
            </View>
            <Text style={s.titel}>Rechnungsentwurf</Text>
            <Text>
              Baustelle: {g.baustelle}
              {g.adresse ? `, ${g.adresse}` : ""}
              {g.auftragsnummer ? ` · Auftrag ${g.auftragsnummer}` : ""}
            </Text>

            <View style={s.tabKopf}>
              <Text style={SPALTEN.text}>Leistung</Text>
              <Text style={[SPALTEN.menge, s.rechts]}>Menge</Text>
              <Text style={[SPALTEN.einheit, s.rechts]}>Einheit</Text>
              <Text style={[SPALTEN.preis, s.rechts]}>Einzelpreis</Text>
              <Text style={[SPALTEN.betrag, s.rechts]}>Betrag</Text>
            </View>
            {pos.map((p, i) => (
              <View key={i} style={s.zeile} wrap={false}>
                <Text style={SPALTEN.text}>{p.text}</Text>
                <Text style={[SPALTEN.menge, s.rechts]}>{p.menge === null ? "?" : zahl(p.menge)}</Text>
                <Text style={[SPALTEN.einheit, s.rechts]}>{p.einheit}</Text>
                <Text style={[SPALTEN.preis, s.rechts, ...(p.einzelCent === null ? [s.fehlt] : [])]}>{p.einzelCent === null ? "fehlt" : euro(p.einzelCent)}</Text>
                <Text style={[SPALTEN.betrag, s.rechts]}>{euro(p.betragCent)}</Text>
              </View>
            ))}
            <View style={s.summe}>
              <Text style={SPALTEN.text}>Summe netto{unvollstaendig ? " (unvollständig, Preise fehlen)" : ""}</Text>
              <Text style={[SPALTEN.betrag, s.rechts]}>{euro(summe)}</Text>
            </View>
            {unvollstaendig && <Text style={[s.hinweis, s.fehlt]}>Für einige Positionen fehlt ein Preis. Bitte in den Einstellungen Stundensätze und Materialpreise ergänzen.</Text>}
            <Text style={[s.hinweis, { marginTop: 14 }]}>
              Grundlage: {berichte.map((b) => `${b.berichtsart} vom ${datumDeutsch(b.datum)} (Version ${b.version}${b.freigabe ? `, ${b.freigabe}` : ""})`).join("; ")}.
            </Text>
            <Text style={s.fuss} fixed>
              Erstellt mit Regiebuch (Prototyp). Preise aus den Einstellungen des Betriebs, Mengen aus den bestätigten Berichtsversionen.
            </Text>
          </Page>
        );
      })}
    </Document>
  );
}

export function rechnungsentwurfPdf(kopf: RechnungKopf, gruppen: BaustellenGruppe[]) {
  return renderToBuffer(<Entwurf kopf={kopf} gruppen={gruppen} />);
}
