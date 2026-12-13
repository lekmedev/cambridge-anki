import { modelDef } from "../lib/notes";
const on = modelDef({ audioOnBack: true }).templates[0];
const off = modelDef({ audioOnBack: false }).templates[0];
console.log("front has audio tag:", on.qfmt.includes("{{AudioUs}}"));
console.log("back ON has audio:", on.afmt.includes("{{AudioUs}}"));
console.log("back OFF has audio:", off.afmt.includes("{{AudioUs}}"));
console.log("--- back OFF ---");
console.log(off.afmt);
