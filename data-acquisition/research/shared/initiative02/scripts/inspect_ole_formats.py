from pathlib import Path
import olefile

BASE = Path(__file__).resolve().parents[1]
RAW = BASE / "raw" / "hcp" / "regional_accounts"

for path in RAW.rglob("*.xls"):

    print("\nFILE:", path.parent.name)

    with olefile.OleFileIO(str(path)) as ole:

        streams = [
            "/".join(s)
            for s in ole.listdir()
        ]

        print("STREAMS:", streams)

        if ole.exists("WordDocument"):
            print("REAL FORMAT: Microsoft Word .doc")

        elif ole.exists("Workbook") or ole.exists("Book"):
            print("REAL FORMAT: Microsoft Excel .xls")

        elif ole.exists("PowerPoint Document"):
            print("REAL FORMAT: PowerPoint .ppt")

        else:
            print("REAL FORMAT: UNKNOWN")
