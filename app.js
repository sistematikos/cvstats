import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const MASTER_SUPA_URL = "https://ajdimbptzoeqzrrioywt.supabase.co";
const MASTER_SUPA_KEY = "sb_publishable_aVydbrj88elb7XVq1yopFw_2U4MHgHv";

const supabaseMaster = createClient(MASTER_SUPA_URL, MASTER_SUPA_KEY);

// Hardware ID persistente para no consumir cupos extra cuando se actualiza el navegador
const getHardwareID = () => {
    let deviceId = localStorage.getItem('control_voley_device_uuid');
    if (!deviceId) {
        deviceId = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).substring(2, 10)}`);
        localStorage.setItem('control_voley_device_uuid', deviceId);
    }
    return btoa(deviceId);
};

// 1. Botón de pegado automático directo
const btnPegar = document.getElementById('btnPegarPortapapeles');
if (btnPegar) {
    btnPegar.addEventListener('click', async () => {
        try {
            if (navigator.clipboard && navigator.clipboard.readText) {
                const textoCopiado = await navigator.clipboard.readText();
                document.getElementById('tokenInput').value = textoCopiado.replace(/\s+/g, '').trim();
                const statusDiv = document.getElementById('statusMsg');
                if (statusDiv) {
                    statusDiv.className = "text-xs font-bold text-emerald-600";
                    statusDiv.innerText = "¡Código pegado con éxito!";
                }
            } else {
                alert("Tu navegador no permite lectura automática. Mantén presionado el cuadro de texto.");
            }
        } catch (err) {
            alert("No se pudo acceder al portapapeles. Mantén presionado el recuadro para pegar tu código.");
        }
    });
}

// 2. Proceso de activación exclusivo por Licencia
async function procesarActivacionEInstalacion() {
    // Limpia espacios y saltos de línea accidentales al pegar desde WhatsApp
    const rawToken = document.getElementById('tokenInput').value.replace(/\s+/g, '').trim();
    const statusDiv = document.getElementById('statusMsg');
    if (!rawToken) return alert("Por favor, pega el código de licencia primero.");

    const btn = document.getElementById('btnActivarEInstalar');
    btn.disabled = true;
    btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Verificando licencia...`;

    try {
        let data;
        try {
            data = JSON.parse(atob(rawToken));
        } catch {
            throw new Error("El formato del token está dañado o incompleto.");
        }

        const hwID = getHardwareID();
        const activationId = (data.clubId || data.activation_id || '').trim();

        if (!activationId) {
            throw new Error("El token no contiene un ID de club válido.");
        }

        // Consulta directa a la tabla de licencias en Supabase Maestro
        const { data: empresaData, error: empresaError } = await supabaseMaster
            .from('licencias')
            .select('*')
            .eq('id', activationId)
            .single();

        if (empresaError || !empresaData) {
            throw new Error("El club o la licencia no existe en el sistema.");
        }

        // Verificar si la licencia está activa (si existe la columna activa/estatus)
        if (empresaData.activa === false) {
            throw new Error("Esta licencia se encuentra suspendida o inactiva.");
        }

        let equiposLicencia = Array.isArray(empresaData.equipos) ? [...empresaData.equipos] : [];
        let limiteStr = String(empresaData.limite_dispositivos || data.limite || "3").trim();
        let limiteLicencia = (limiteStr.toLowerCase() === "ilimitado") ? 999 : (parseInt(limiteStr, 10) || 3);

        if (!equiposLicencia.includes(hwID) && equiposLicencia.length >= limiteLicencia) {
            alert(`Error: Límite de dispositivos (${limiteLicencia}) alcanzado para esta licencia.`);
            btn.disabled = false;
            btn.innerHTML = `<i class="fas fa-download text-sm"></i> Instalar Módulo y Comenzar`;
            return;
        }

        if (!equiposLicencia.includes(hwID)) {
            equiposLicencia.push(hwID);
            const { error: updateError } = await supabaseMaster
                .from('licencias')
                .update({ equipos: equiposLicencia })
                .eq('id', activationId);

            if (updateError) {
                console.warn("No se pudo registrar el dispositivo en la nube:", updateError.message);
            }
        }

        // Limpiar corchetes accidentales en URL/Key y guardar sesión unificada para todos los módulos
        const cleanUrl = (empresaData.supabase_url || data.supabaseUrl || '').replace(/[\[\]]/g, '').trim();
        const cleanKey = (empresaData.supabase_key || data.supabaseKey || '').replace(/[\[\]]/g, '').trim();

        if (!cleanUrl || !cleanKey) {
            throw new Error("La licencia no tiene configurada la conexión a la base de datos del club.");
        }

        localStorage.setItem('control_voley_supa_url', cleanUrl);
        localStorage.setItem('control_voley_supa_key', cleanKey);
        localStorage.setItem('control_voley_supa_bucket', empresaData.bucket || data.bucket || activationId.toLowerCase());

        if (empresaData.nombre || data.clubNombre) {
            localStorage.setItem('control_voley_club_nombre', empresaData.nombre || data.clubNombre);
        }

        localStorage.setItem('youcontrol_empresa_id', activationId);
        localStorage.setItem('control_voley_club_id', activationId);
        localStorage.setItem('licencia_validada', 'true');

        // Acceso directo o prompt de instalación PWA
        if (window.deferredPrompt) {
            if (statusDiv) {
                statusDiv.className = "text-xs font-bold text-amber-600";
                statusDiv.innerText = "Confirmando instalación de la App...";
            }

            window.deferredPrompt.prompt();
            const userChoice = await window.deferredPrompt.userChoice;
            window.deferredPrompt = null;

            if (userChoice.outcome === 'accepted') {
                if (statusDiv) {
                    statusDiv.className = "text-xs font-bold text-emerald-600";
                    statusDiv.innerText = "¡App instalada! Entrando...";
                }
                setTimeout(() => window.location.replace('index_stats.html'), 300);
            } else {
                // Permite continuar aunque el usuario cancele el banner nativo de instalación
                if (statusDiv) {
                    statusDiv.className = "text-xs font-bold text-emerald-600";
                    statusDiv.innerText = "Licencia activada. Entrando al módulo...";
                }
                setTimeout(() => window.location.replace('index_stats.html'), 400);
            }
        } else {
            if (statusDiv) {
                statusDiv.className = "text-xs font-bold text-emerald-600";
                statusDiv.innerText = "Licencia válida. Entrando...";
            }
            setTimeout(() => window.location.replace('index_stats.html'), 300);
        }

    } catch (e) {
        console.error("Error al procesar activación:", e);
        alert("Código de licencia inválido: " + e.message);
        btn.disabled = false;
        btn.innerHTML = `<i class="fas fa-download text-sm"></i> Instalar Módulo y Comenzar`;
    }
}

const btnActivar = document.getElementById('btnActivarEInstalar');
if (btnActivar) {
    btnActivar.addEventListener('click', procesarActivacionEInstalacion);
}
