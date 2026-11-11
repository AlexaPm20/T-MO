"""Rutas de las tools de Tmo-T AI (bajo api/agente/)."""
from django.urls import path

from .tools import TOOLS
from .views import (CancelarAccionView, CatalogoToolsView, ChatView, ConfirmarAccionView, SugerenciasView,
                    vista_de_tool)

urlpatterns = [
    path('chat/', ChatView.as_view(), name='agente-chat'),
    path('sugerencias/', SugerenciasView.as_view(), name='agente-sugerencias'),
    path('tools/', CatalogoToolsView.as_view(), name='agente-tools'),
    *[path(f'tools/{nombre}/', vista_de_tool(herramienta), name=f'agente-tool-{nombre}')
      for nombre, herramienta in TOOLS.items()],
    path('acciones/<uuid:pk>/confirmar/', ConfirmarAccionView.as_view(), name='agente-accion-confirmar'),
    path('acciones/<uuid:pk>/cancelar/', CancelarAccionView.as_view(), name='agente-accion-cancelar'),
]
