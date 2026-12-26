"""pyfive 1.3.1, a reader for HDF5 files in plain Python: https://github.com/jjhelmus/pyfive

Copyright (c) 2016 Jonathan J. Helmus, BSD 3-Clause, see LICENSE in this folder. Changed for the Studio so that
it needs only NumPy: imports are relative, the fletcher32 checksum is worked out here, fsspec is asked for only
when a remote file is read, and the command line tools are left out.
"""
from .high_level import Dataset, File, Group

__version__ = "1.3.1"
