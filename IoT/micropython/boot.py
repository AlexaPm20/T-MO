# Se ejecuta primero en cada arranque; la red se conecta desde main.py.
import gc

import esp

esp.osdebug(None)
gc.collect()
