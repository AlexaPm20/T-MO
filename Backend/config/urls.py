from django.conf import settings
from django.conf.urls.static import static
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework.routers import DefaultRouter

from actividades.views import ActividadViewSet, EntregableViewSet
from agente.views import (ClaveAgenteView, DiaLibreView, DispositivoConexionView, DispositivoEntradaView,
                          DispositivoPuenteEntregarView, DispositivoPuenteTomarView, EscuchandoView, MiAgenteView,
                          OficinaEscenaDirectorPosicionesView, OficinaEscenaDirectorView, OficinaEscenaOrdenView,
                          OficinaAbrirView, OficinaEscenaView, OficinaEventosTokenView, OficinaEventosView,
                          OficinaProyectoView,
                          OficinaSimulacionDatosView, OficinaSimulacionEstadoView, OficinaSimulacionEventosView,
                          OficinaSimulacionOrdenesView,
                          OficinaView, PeticionViewSet, ProbarAgenteView)
from agente.firmware import ArchivoFirmwareView, FirmwareDispositivoView
from agente.vinculacion import (ActualizarStickView, AjustesAgenteView, EstadoVinculacionView, FirmwareView,
                                IniciarVinculacionView, InstalarView, RedesAgenteView, VincularView)
from agente.saludo import SaludoAudioView, SaludoDispositivoView
from agente.voz import (DispositivoEscuchandoView, DispositivoHablarView, DispositivoNuevaConversacionView,
                        DispositivoVozView)
from analitica.views import (AlgoritmosView, AnalizarView, ConjuntoDatosViewSet, DatosOrigenView, ExtraccionViewSet,
                             ModeloAnalisisViewSet, ResumenView)
from comun.archivos import MiniaturaArchivoView, SubirArchivoView
from documentos.views import ComentarioViewSet, MinutaViewSet, PdfBorradorView, PlantillaViewSet, ReporteViewSet
from incidentes.views import IncidenteViewSet
from notificaciones.views import NotificacionViewSet
from proyectos.views import (ArchivoProyectoViewSet, EquipoViewSet, FuncionViewSet, GastoViewSet, InvitacionViewSet,
                             ProyectoViewSet)
from reuniones.views import ReunionViewSet
from usuarios.views import (AparienciaView, BootstrapView, CambiarPasswordView, CodigoSesionView, LiberarSesionView,
                            LoginView, LogoutView, PerfilView, RecuperarPasswordView, RefreshConSesionView,
                            ReenviarVerificacionView, RegistroView, RestablecerPasswordView, UsuarioViewSet,
                            VerificarCorreoView)

router = DefaultRouter()
router.register('usuarios', UsuarioViewSet, basename='usuario')
router.register('funciones', FuncionViewSet, basename='funcion')
router.register('proyectos', ProyectoViewSet, basename='proyecto')
router.register('invitaciones', InvitacionViewSet, basename='invitacion')
router.register('equipos', EquipoViewSet, basename='equipo')
router.register('gastos', GastoViewSet, basename='gasto')
router.register('archivos-proyecto', ArchivoProyectoViewSet, basename='archivo-proyecto')
router.register('actividades', ActividadViewSet, basename='actividad')
router.register('entregables', EntregableViewSet, basename='entregable')
router.register('plantillas', PlantillaViewSet, basename='plantilla')
router.register('reportes', ReporteViewSet, basename='reporte')
router.register('minutas', MinutaViewSet, basename='minuta')
router.register('comentarios', ComentarioViewSet, basename='comentario')
router.register('incidentes', IncidenteViewSet, basename='incidente')
router.register('reuniones', ReunionViewSet, basename='reunion')
router.register('peticiones', PeticionViewSet, basename='peticion')
router.register('notificaciones', NotificacionViewSet, basename='notificacion')
router.register('analitica/extracciones', ExtraccionViewSet, basename='extraccion')
router.register('analitica/conjuntos', ConjuntoDatosViewSet, basename='conjunto-datos')
router.register('analitica/modelos', ModeloAnalisisViewSet, basename='modelo-analisis')

auth = [
    path('login/', LoginView.as_view(), name='login'),
    path('registro/', RegistroView.as_view(), name='registro'),
    path('verificar/', VerificarCorreoView.as_view(), name='verificar'),
    path('reenviar-verificacion/', ReenviarVerificacionView.as_view(), name='reenviar-verificacion'),
    path('refresh/', RefreshConSesionView.as_view(), name='refresh'),
    path('logout/', LogoutView.as_view(), name='logout'),
    path('sesion/codigo/', CodigoSesionView.as_view(), name='sesion-codigo'),
    path('sesion/liberar/', LiberarSesionView.as_view(), name='sesion-liberar'),
    path('yo/', PerfilView.as_view(), name='perfil'),
    path('yo/apariencia/', AparienciaView.as_view(), name='apariencia'),
    path('cambiar-password/', CambiarPasswordView.as_view(), name='cambiar-password'),
    path('recuperar/', RecuperarPasswordView.as_view(), name='recuperar'),
    path('restablecer/', RestablecerPasswordView.as_view(), name='restablecer'),
]

urlpatterns = [
    path('api/bootstrap/', BootstrapView.as_view(), name='bootstrap'),
    path('api/auth/', include(auth)),
    path('api/agente/', MiAgenteView.as_view(), name='mi-agente'),
    path('api/agente/clave/', ClaveAgenteView.as_view(), name='agente-clave'),
    path('api/agente/vincular/', VincularView.as_view(), name='agente-vincular'),
    path('api/agente/ajustes/', AjustesAgenteView.as_view(), name='agente-ajustes'),
    path('api/agente/redes/', RedesAgenteView.as_view(), name='agente-redes'),
    path('api/agente/firmware/', FirmwareView.as_view(), name='agente-firmware'),
    path('api/agente/instalar/', InstalarView.as_view(), name='agente-instalar'),
    path('api/agente/actualizar/', ActualizarStickView.as_view(), name='agente-actualizar'),
    path('api/dispositivo/firmware/', FirmwareDispositivoView.as_view(), name='dispositivo-firmware'),
    path('api/dispositivo/firmware/archivo/', ArchivoFirmwareView.as_view(), name='dispositivo-firmware-archivo'),
    path('api/dispositivo/vincular/iniciar/', IniciarVinculacionView.as_view(), name='vincular-iniciar'),
    path('api/dispositivo/vincular/estado/', EstadoVinculacionView.as_view(), name='vincular-estado'),
    path('api/agente/probar/', ProbarAgenteView.as_view(), name='agente-probar'),
    path('api/agente/', include('agente.urls')),
    path('api/dispositivo/conexion/', DispositivoConexionView.as_view(), name='dispositivo-conexion'),
    path('api/dispositivo/entrada/', DispositivoEntradaView.as_view(), name='dispositivo-entrada'),
    path('api/dispositivo/voz/', DispositivoVozView.as_view(), name='dispositivo-voz'),
    path('api/dispositivo/conversacion/nueva/', DispositivoNuevaConversacionView.as_view(),
         name='dispositivo-conversacion-nueva'),
    path('api/dispositivo/voz/hablar/', DispositivoHablarView.as_view(), name='dispositivo-voz-hablar'),
    path('api/dispositivo/escuchando/', DispositivoEscuchandoView.as_view(), name='dispositivo-escuchando'),
    path('api/dispositivo/saludo/', SaludoDispositivoView.as_view(), name='dispositivo-saludo'),
    path('api/dispositivo/saludo/audio/', SaludoAudioView.as_view(), name='dispositivo-saludo-audio'),
    path('api/dispositivo/puente/tomar/', DispositivoPuenteTomarView.as_view(), name='puente-tomar'),
    path('api/dispositivo/puente/entregar/', DispositivoPuenteEntregarView.as_view(), name='puente-entregar'),
    path('api/archivos/miniatura/', MiniaturaArchivoView.as_view(), name='archivo-miniatura'),
    path('api/archivos/', SubirArchivoView.as_view(), name='archivos'),
    path('api/documentos/pdf/', PdfBorradorView.as_view(), name='documento-pdf-borrador'),
    path('api/agente/oficina/', OficinaView.as_view(), name='agente-oficina'),
    path('api/agente/oficina/<int:pk>/', OficinaProyectoView.as_view(), name='agente-oficina-proyecto'),
    path('api/agente/oficina/<int:pk>/escena/', OficinaEscenaView.as_view(), name='agente-oficina-escena'),
    path('api/agente/oficina/<int:pk>/escena/abrir/', OficinaAbrirView.as_view(), name='agente-oficina-escena-abrir'),
    path('api/agente/oficina/<int:pk>/escena/director/', OficinaEscenaDirectorView.as_view(),
         name='agente-oficina-escena-director'),
    path('api/agente/oficina/<int:pk>/escena/director/posiciones/', OficinaEscenaDirectorPosicionesView.as_view(),
         name='agente-oficina-escena-director-posiciones'),
    path('api/agente/oficina/<int:pk>/escena/orden/', OficinaEscenaOrdenView.as_view(),
         name='agente-oficina-escena-orden'),
    path('api/agente/oficina/<int:pk>/simulacion/datos/', OficinaSimulacionDatosView.as_view(),
         name='agente-oficina-simulacion-datos'),
    path('api/agente/oficina/<int:pk>/simulacion/estado/', OficinaSimulacionEstadoView.as_view(),
         name='agente-oficina-simulacion-estado'),
    path('api/agente/oficina/<int:pk>/simulacion/ordenes/', OficinaSimulacionOrdenesView.as_view(),
         name='agente-oficina-simulacion-ordenes'),
    path('api/agente/oficina/<int:pk>/simulacion/eventos/', OficinaSimulacionEventosView.as_view(),
         name='agente-oficina-simulacion-eventos'),
    path('api/agente/oficina/<int:pk>/dia-libre/', DiaLibreView.as_view(), name='agente-oficina-dia-libre'),
    path('api/agente/oficina/<int:pk>/eventos/token/', OficinaEventosTokenView.as_view(), name='agente-oficina-eventos-token'),
    path('api/agente/oficina/<int:pk>/eventos/', OficinaEventosView.as_view(), name='agente-oficina-eventos'),
    path('api/agente/escuchando/', EscuchandoView.as_view(), name='agente-escuchando'),
    path('api/analitica/analizar/', AnalizarView.as_view(), name='analitica-analizar'),
    path('api/analitica/datos/', DatosOrigenView.as_view(), name='analitica-datos'),
    path('api/analitica/resumen/', ResumenView.as_view(), name='analitica-resumen'),
    path('api/analitica/algoritmos/', AlgoritmosView.as_view(), name='analitica-algoritmos'),
    path('api/', include(router.urls)),
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path('api/docs/', SpectacularSwaggerView.as_view(url_name='schema'), name='docs'),
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
