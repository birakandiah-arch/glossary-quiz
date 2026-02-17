import pandas as pd, json

df = pd.read_excel("Glossary.xlsx")
out = []
for _, r in df.iterrows():
    out.append({
        "term_en": str(r["English Term"]).strip(),
        "term_fr": str(r["French Translation"]).strip(),
        "context": str(r["Example in CV / Job Context"]).strip(),
    })

with open("data/glossary.json", "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=2)

print(f"OK: {len(out)} termes -> data/glossary.json")
