import uuid

from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('agente', '0006_consola_agente'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='ConversacionAgente',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('titulo', models.CharField(max_length=90)),
                ('actualizada', models.DateTimeField(auto_now=True)),
                ('usuario', models.ForeignKey(on_delete=models.CASCADE, related_name='conversaciones_agente',
                                              to=settings.AUTH_USER_MODEL)),
            ],
            options={'indexes': [models.Index(fields=['usuario', '-actualizada'], name='ix_conversacion_usuario')]},
        ),
        migrations.CreateModel(
            name='TurnoAgente',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('mensaje', models.CharField(max_length=500)),
                ('resultado', models.JSONField()),
                ('fecha', models.DateTimeField(auto_now_add=True)),
                ('conversacion', models.ForeignKey(on_delete=models.CASCADE, related_name='turnos',
                                                   to='agente.conversacionagente')),
            ],
        ),
    ]
