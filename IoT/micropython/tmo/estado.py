"""Estado que el puente comparte con la interfaz del Stick."""

puente = "Iniciando"
codigo = None  # código de vinculación que la pantalla muestra mientras el Stick espera a que lo vinculen en la web
con_hora = False  # el reloj ya tiene la hora de internet (para mostrarla en reposo)
actualizando = False  # descargando una versión nueva del firmware
progreso = 0.0  # avance de la actualización, de 0 a 1
actividad = 0  # ticks_ms de la última actividad del puente (ajustes nuevos, etc.): despierta la carita
reaccion = None  # gesto que el puente le pide a la carita: "feliz", "triste"...
hablando = False  # la bocina está sonando: el puente no descarga firmware ni saludo en ese momento
