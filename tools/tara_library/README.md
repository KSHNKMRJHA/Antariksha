# Tara's library

One file, `user/tara/models/tara-library.db`: articles about space from the English Wikipedia (CC BY-SA 4.0) and the
record of every launch, spacecraft and landing from GCAT (J. McDowell, CC BY 4.0). `engine/tara_library.py` reads it.
Without the file Tara works as before.

    python pick.py <part of Wikipedia>.parquet out/<n>.jsonl titles.json often.json      for each of the 86 parts (37 GB in all)
    python build.py out <folder with GCAT's tsv files> tara-library.db

The parts are `enwiki/data/*.parquet` of huggingface.co/datasets/wikimedia/structured-wikipedia. `titles.json` and `often.json` may be left out: titles that
are wanted in any case, and titles that other space articles name often (people, companies), for which a looser rule holds.
`pick.py` needs pyarrow.
Run both with `python -I`: what they read was written by strangers.
