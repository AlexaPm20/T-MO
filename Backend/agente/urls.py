"""Rutas de las tools de Tmo-T AI (bajo api/agente/)."""
from django.urls import include, path
from rest_framework.routers import SimpleRouter

from . import consola
from .conversaciones import ConversacionDetalleView, ConversacionesView

from .tools import TOOLS
from .views import (CalificarView, CancelarAccionView, CatalogoToolsView, ChatView, ConfirmarAccionView,
                    SugerenciasView, vista_de_tool)
from .voz_navegador import TranscribirView

consola_rutas = SimpleRouter()
consola_rutas.register('banco', consola.BancoViewSet, basename='consola-banco')
consola_rutas.register('registro', consola.RegistroViewSet, basename='consola-registro')
consola_rutas.register('aprendizaje', consola.AprendizajeViewSet, basename='consola-aprendizaje')
consola_rutas.register('guias', consola.AliasGuiaViewSet, basename='consola-guia')
consola_rutas.register('correcciones', consola.CorreccionVozViewSet, basename='consola-correcciones')

urlpatterns = [
    path('consola/resumen/', consola.ResumenView.as_view(), name='consola-resumen'),
    path('consola/chat/', consola.ChatConsolaView.as_view(), name='consola-chat'),
    path('consola/banco/incluidas/', consola.IncluidasView.as_view(), name='consola-incluidas'),
    path('consola/guias/opciones/', consola.GuiaOpcionesView.as_view(), name='consola-guias-opciones'),
    path('consola/guias/incluidas/', consola.GuiasIncluidasView.as_view(), name='consola-guias-incluidas'),
    path('consola/voz/probar/', consola.ProbarVozView.as_view(), name='consola-voz-probar'),
    path('consola/voz/muestras/', consola.MuestrasVozView.as_view(), name='consola-voz-muestras'),
    path('consola/voz/muestras/<str:nombre>/audio/', consola.MuestraVozAudioView.as_view(), name='consola-voz-muestra'),
    path('consola/ensenar/opciones/', consola.EnsenarOpcionesView.as_view(), name='consola-ensenar-opciones'),
    path('consola/', include(consola_rutas.urls)),
    path('chat/', ChatView.as_view(), name='agente-chat'),
    path('calificar/', CalificarView.as_view(), name='agente-calificar'),
    path('conversaciones/', ConversacionesView.as_view(), name='agente-conversaciones'),
    path('conversaciones/<uuid:pk>/', ConversacionDetalleView.as_view(), name='agente-conversacion'),
    path('voz/transcribir/', TranscribirView.as_view(), name='agente-transcribir'),
    path('sugerencias/', SugerenciasView.as_view(), name='agente-sugerencias'),
    path('tools/', CatalogoToolsView.as_view(), name='agente-tools'),
    *[path(f'tools/{nombre}/', vista_de_tool(herramienta), name=f'agente-tool-{nombre}')
      for nombre, herramienta in TOOLS.items()],
    path('acciones/<uuid:pk>/confirmar/', ConfirmarAccionView.as_view(), name='agente-accion-confirmar'),
    path('acciones/<uuid:pk>/cancelar/', CancelarAccionView.as_view(), name='agente-accion-cancelar'),
]
