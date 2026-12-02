import { useEffect, useRef, useState } from "react";
import { supabase } from "./lib/supabase";
import "./Admin.css";

const DREAMSAN_UID = "6b1d0e3a-eac9-4c64-acf7-b6b8f8bf8d19";
const MAXIMO_IMAGEN = 30 * 1024 * 1024;
const LADO_MAXIMO_WEBP = 3840;
const CALIDAD_WEBP = 0.9;
const VERSION_PANEL =
  "v3.3 · Obras · categorías · comentarios · likes";

const CATEGORIAS_OBRA = ["Ilustración", "Fotografía", "Arte Digital"];

const AUDIO_DEDICATORIA = "/dedicatoria.mp3";
const AUDIO_INICIO_SEG = 0; // Segundo donde empieza el fragmento (ej. 35)
const AUDIO_FIN_SEG = null; // Segundo donde termina (ej. 75), o null para toda la pista

const FORMATOS_PERMITIDOS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const cargarImagen = (archivo) =>
  new Promise((resolve, reject) => {
    const imagen = new Image();
    const url = URL.createObjectURL(archivo);

    imagen.onload = () => {
      URL.revokeObjectURL(url);
      resolve(imagen);
    };

    imagen.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No se pudo leer la imagen seleccionada."));
    };

    imagen.src = url;
  });

const convertirAWebp = async (archivo) => {
  const imagen = await cargarImagen(archivo);
  const ladoMayor = Math.max(imagen.naturalWidth, imagen.naturalHeight);
  const escala = Math.min(1, LADO_MAXIMO_WEBP / ladoMayor);
  const ancho = Math.max(1, Math.round(imagen.naturalWidth * escala));
  const alto = Math.max(1, Math.round(imagen.naturalHeight * escala));
  const canvas = document.createElement("canvas");
  const contexto = canvas.getContext("2d");

  if (!contexto) {
    throw new Error("Tu navegador no pudo preparar la imagen.");
  }

  canvas.width = ancho;
  canvas.height = alto;
  contexto.imageSmoothingEnabled = true;
  contexto.imageSmoothingQuality = "high";
  contexto.drawImage(imagen, 0, 0, ancho, alto);

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (resultado) => {
        if (resultado) {
          resolve(resultado);
        } else {
          reject(new Error("Tu navegador no pudo convertir la imagen a WebP."));
        }
      },
      "image/webp",
      CALIDAD_WEBP,
    );
  });

  const nombreSinExtension =
    archivo.name.replace(/\.[^/.]+$/, "").trim() || "obra";

  return new File([blob], `${nombreSinExtension}.webp`, {
    type: "image/webp",
    lastModified: Date.now(),
  });
};

const obtenerFechaActual = () => {
  const fecha = new Date();
  fecha.setMinutes(fecha.getMinutes() - fecha.getTimezoneOffset());
  return fecha.toISOString().slice(0, 10);
};

function IconoImagen() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13Z" />
      <path d="m5 17 4.2-4.2a1 1 0 0 1 1.4 0l2.2 2.2 1.7-1.7a1 1 0 0 1 1.4 0L20 17.4" />
      <circle cx="15.8" cy="8.2" r="1.7" />
    </svg>
  );
}

function EsquinaGotica({ posicion }) {
  return (
    <svg
      className={`esquina-gotica ${posicion}`}
      viewBox="0 0 80 80"
      aria-hidden="true"
    >
      <path d="M4 76V16C4 9 9 4 16 4H76" strokeWidth="1.4" />
      <path
        d="M10 70V22C10 15 15 10 22 10H70"
        strokeWidth="0.8"
        opacity="0.6"
      />
      <path d="M16 4C16 14 26 16 26 26C16 26 14 16 4 16" strokeWidth="1.1" />
      <path
        d="M26 26C32 20 40 20 46 14M26 26C20 32 20 40 14 46"
        strokeWidth="0.9"
      />
      <path
        d="M36 4C34 10 38 14 44 10M4 36C10 34 14 38 10 44"
        strokeWidth="0.9"
      />
      <circle cx="15" cy="15" r="2.2" fill="currentColor" />
    </svg>
  );
}

function GestorObras({ actualizacion }) {
  const [obras, setObras] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [obraEditando, setObraEditando] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [eliminando, setEliminando] = useState(null);
  const [conteosLikes, setConteosLikes] = useState({});

  const cargarObras = async () => {
    setCargando(true);
    setError("");

    const { data, error: errorConsulta } = await supabase
      .from("obras")
      .select("*")
      .order("created_at", { ascending: false });

    if (errorConsulta) {
      setError(`No se pudieron cargar las obras: ${errorConsulta.message}`);
    } else {
      const obrasCargadas = data ?? [];
      setObras(obrasCargadas);

      if (obrasCargadas.length > 0) {
        const { data: resumenLikes } = await supabase.rpc("obtener_likes", {
          p_obras: obrasCargadas.map((obra) => String(obra.id)),
          p_visitante_id: DREAMSAN_UID,
        });

        setConteosLikes(
          Object.fromEntries(
            (resumenLikes ?? []).map((fila) => [
              fila.obra_id,
              Number(fila.total),
            ]),
          ),
        );
      }
    }

    setCargando(false);
  };

  useEffect(() => {
    cargarObras();
  }, [actualizacion]);

  const obtenerUrlImagen = (imagenPath) =>
    supabase.storage.from("obras").getPublicUrl(imagenPath).data.publicUrl;

  const cambiarEstado = async (obra, campo) => {
    setError("");

    const nuevoValor = !obra[campo];
    const { error: errorActualizacion } = await supabase
      .from("obras")
      .update({ [campo]: nuevoValor, updated_at: new Date().toISOString() })
      .eq("id", obra.id);

    if (errorActualizacion) {
      setError(`No se pudo actualizar la obra: ${errorActualizacion.message}`);
      return;
    }

    setObras((obrasActuales) =>
      obrasActuales.map((obraActual) =>
        obraActual.id === obra.id
          ? { ...obraActual, [campo]: nuevoValor }
          : obraActual,
      ),
    );
  };

  const guardarEdicion = async (evento) => {
    evento.preventDefault();
    setGuardando(true);
    setError("");

    const datos = new FormData(evento.currentTarget);
    const nuevaImagen = datos.get("imagen");
    let nuevaImagenPath = null;

    if (nuevaImagen?.size) {
      if (!FORMATOS_PERMITIDOS[nuevaImagen.type]) {
        setError("La nueva imagen debe ser JPG, PNG o WebP.");
        setGuardando(false);
        return;
      }

      if (nuevaImagen.size > MAXIMO_IMAGEN) {
        setError("La nueva imagen no puede superar los 30 MB.");
        setGuardando(false);
        return;
      }

      const {
        data: { user },
        error: errorUsuario,
      } = await supabase.auth.getUser();

      if (errorUsuario || !user) {
        setError("Tu sesión venció. Vuelve a iniciar sesión.");
        setGuardando(false);
        return;
      }

      let imagenOptimizada;

      try {
        imagenOptimizada = await convertirAWebp(nuevaImagen);
      } catch (errorConversion) {
        setError(errorConversion.message);
        setGuardando(false);
        return;
      }

      if (imagenOptimizada.size > MAXIMO_IMAGEN) {
        setError(
          "La imagen convertida continúa superando los 30 MB. Intenta exportarla con menor resolución.",
        );
        setGuardando(false);
        return;
      }

      nuevaImagenPath = `${user.id}/${crypto.randomUUID()}.webp`;

      const { error: errorSubida } = await supabase.storage
        .from("obras")
        .upload(nuevaImagenPath, imagenOptimizada, {
          contentType: "image/webp",
          cacheControl: "3600",
          upsert: false,
        });

      if (errorSubida) {
        setError(`No se pudo subir la nueva imagen: ${errorSubida.message}`);
        setGuardando(false);
        return;
      }
    }

    const cambios = {
      titulo: String(datos.get("titulo")).trim(),
      categoria: String(datos.get("categoria") || "Ilustración"),
      descripcion: String(datos.get("descripcion")).trim(),
      fecha_publicacion: datos.get("fecha_publicacion"),
      publicada: datos.get("publicada") === "on",
      destacada: datos.get("destacada") === "on",
      updated_at: new Date().toISOString(),
    };

    if (nuevaImagenPath) {
      cambios.imagen_path = nuevaImagenPath;
    }

    const { data, error: errorActualizacion } = await supabase
      .from("obras")
      .update(cambios)
      .eq("id", obraEditando.id)
      .select()
      .single();

    if (errorActualizacion) {
      if (nuevaImagenPath) {
        await supabase.storage.from("obras").remove([nuevaImagenPath]);
      }
      setError(`No se pudieron guardar los cambios: ${errorActualizacion.message}`);
    } else {
      if (nuevaImagenPath) {
        await supabase.storage
          .from("obras")
          .remove([obraEditando.imagen_path]);
      }
      setObras((obrasActuales) =>
        obrasActuales.map((obra) => (obra.id === data.id ? data : obra)),
      );
      setObraEditando(null);
    }

    setGuardando(false);
  };

  const eliminarObra = async (obra) => {
    const confirmada = window.confirm(
      `¿Seguro que quieres eliminar “${obra.titulo}”? Esta acción no se puede deshacer.`,
    );

    if (!confirmada) return;

    setEliminando(obra.id);
    setError("");

    const { error: errorLikes } = await supabase
      .from("likes_obras")
      .delete()
      .eq("obra_id", String(obra.id));

    if (errorLikes) {
      setError(`No se pudieron eliminar los likes de la obra: ${errorLikes.message}`);
      setEliminando(null);
      return;
    }

    const { error: errorComentarios } = await supabase
      .from("comentarios_obras")
      .delete()
      .eq("obra_id", String(obra.id));

    if (errorComentarios) {
      setError(
        `No se pudieron eliminar los comentarios de la obra: ${errorComentarios.message}`,
      );
      setEliminando(null);
      return;
    }

    const { error: errorEliminacion } = await supabase
      .from("obras")
      .delete()
      .eq("id", obra.id);

    if (errorEliminacion) {
      setError(`No se pudo eliminar la obra: ${errorEliminacion.message}`);
      setEliminando(null);
      return;
    }

    const { error: errorImagen } = await supabase.storage
      .from("obras")
      .remove([obra.imagen_path]);

    if (errorImagen) {
      setError(
        "La publicación se eliminó, pero no fue posible borrar su imagen almacenada.",
      );
    }

    setObras((obrasActuales) =>
      obrasActuales.filter((obraActual) => obraActual.id !== obra.id),
    );
    setEliminando(null);
  };

  if (cargando) {
    return (
      <section className="gestor-obras estado-gestor">
        <p>Cargando obras...</p>
      </section>
    );
  }

  return (
    <section className="gestor-obras">
      <div className="gestor-encabezado">
        <div>
          <span className="admin-etiqueta">COLECCIÓN</span>
          <h2>Administrar obras</h2>
        </div>
        <p>
          {obras.length} {obras.length === 1 ? "obra registrada" : "obras registradas"}
        </p>
      </div>

      {error && (
        <p className="formulario-mensaje error mensaje-gestor" role="alert">
          {error}
        </p>
      )}

      {obras.length === 0 ? (
        <div className="gestor-vacio">
          <span className="icono-imagen">
            <IconoImagen />
          </span>
          <h3>Aún no hay obras</h3>
          <p>Cuando publiques la primera, podrás administrarla desde aquí.</p>
        </div>
      ) : (
        <div className="lista-obras">
          {obras.map((obra) => (
            <article className="tarjeta-admin" key={obra.id}>
              <div className="tarjeta-admin-imagen">
                <img src={obtenerUrlImagen(obra.imagen_path)} alt={obra.titulo} />
                <div className="estado-obra">
                  <span className={obra.publicada ? "publicada" : "borrador"}>
                    {obra.publicada ? "Publicada" : "Borrador"}
                  </span>
                  <span className="categoria-badge">
                    {obra.categoria || "Ilustración"}
                  </span>
                  {obra.destacada && <span className="destacada">Destacada</span>}
                </div>
              </div>

              <div className="tarjeta-admin-contenido">
                <div>
                  <h3>{obra.titulo}</h3>
                  <p>{obra.descripcion || "Sin descripción"}</p>
                  <span className="likes-obra-admin">
                    ♥ {conteosLikes[String(obra.id)] ?? 0} Me gusta
                  </span>
                </div>

                <div className="acciones-obra">
                  <button type="button" onClick={() => setObraEditando(obra)}>
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => cambiarEstado(obra, "publicada")}
                  >
                    {obra.publicada ? "Ocultar" : "Publicar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => cambiarEstado(obra, "destacada")}
                  >
                    {obra.destacada ? "Quitar destaque" : "Destacar"}
                  </button>
                  <button
                    className="boton-eliminar"
                    type="button"
                    disabled={eliminando === obra.id}
                    onClick={() => eliminarObra(obra)}
                  >
                    {eliminando === obra.id ? "Eliminando..." : "Eliminar"}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {obraEditando && (
        <div
          className="modal-edicion"
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-edicion"
        >
          <form className="edicion-obra" onSubmit={guardarEdicion}>
            <div className="edicion-encabezado">
              <div>
                <span className="admin-etiqueta">EDITAR PUBLICACIÓN</span>
                <h2 id="titulo-edicion">{obraEditando.titulo}</h2>
              </div>
              <button
                className="cerrar-edicion"
                type="button"
                onClick={() => setObraEditando(null)}
                aria-label="Cerrar edición"
              >
                ×
              </button>
            </div>

            <div className="campos-editor">
              <label className="campo campo-completo">
                <span>Título de la obra</span>
                <input
                  name="titulo"
                  type="text"
                  maxLength="150"
                  defaultValue={obraEditando.titulo}
                  required
                />
              </label>

              <label className="campo campo-completo">
                <span>Categoría</span>
                <select
                  name="categoria"
                  defaultValue={obraEditando.categoria || "Ilustración"}
                  required
                >
                  {CATEGORIAS_OBRA.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>

              <label className="campo campo-completo">
                <span>Descripción</span>
                <textarea
                  name="descripcion"
                  maxLength="2000"
                  defaultValue={obraEditando.descripcion}
                />
              </label>

              <label className="campo campo-completo">
                <span>Fecha de publicación</span>
                <input
                  name="fecha_publicacion"
                  type="date"
                  defaultValue={obraEditando.fecha_publicacion}
                  required
                />
              </label>

              <label className="campo campo-completo">
                <span>Reemplazar imagen (opcional)</span>
                <input
                  name="imagen"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                />
                <small>
                  JPG, PNG o WebP · máximo 30 MB. Se convertirá
                  automáticamente a WebP.
                </small>
              </label>
            </div>

            <div className="edicion-opciones">
              <label>
                <input
                  name="publicada"
                  type="checkbox"
                  defaultChecked={obraEditando.publicada}
                />
                Visible en la galería
              </label>
              <label>
                <input
                  name="destacada"
                  type="checkbox"
                  defaultChecked={obraEditando.destacada}
                />
                Obra destacada
              </label>
            </div>

            <div className="edicion-acciones">
              <button type="button" onClick={() => setObraEditando(null)}>
                Cancelar
              </button>
              <button className="boton-guardar" type="submit" disabled={guardando}>
                {guardando ? "Guardando..." : "Guardar cambios"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

function GestorComentarios() {
  const [comentarios, setComentarios] = useState([]);
  const [titulosObras, setTitulosObras] = useState({});
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [eliminando, setEliminando] = useState(null);
  const [conteosLikes, setConteosLikes] = useState({});
  const [respuestas, setRespuestas] = useState({});
  const [guardandoRespuesta, setGuardandoRespuesta] = useState(null);

  useEffect(() => {
    let componenteActivo = true;

    const cargarComentarios = async () => {
      setCargando(true);
      setError("");

      const [respuestaComentarios, respuestaObras] = await Promise.all([
        supabase
          .from("comentarios_obras")
          .select(
            "id, obra_id, nombre, contenido, created_at, respuesta_admin, respondido_at",
          )
          .order("created_at", { ascending: false }),
        supabase.from("obras").select("id, titulo"),
      ]);

      if (!componenteActivo) return;

      if (respuestaComentarios.error) {
        setError(
          `No se pudieron cargar los comentarios: ${respuestaComentarios.error.message}`,
        );
        setComentarios([]);
      } else {
        const comentariosCargados = respuestaComentarios.data ?? [];
        setComentarios(comentariosCargados);

        if (comentariosCargados.length > 0) {
          const { data: resumenLikes } = await supabase.rpc(
            "obtener_likes_comentarios",
            {
              p_comentarios: comentariosCargados.map(
                (comentario) => comentario.id,
              ),
              p_visitante_id: DREAMSAN_UID,
            },
          );

          if (componenteActivo) {
            setConteosLikes(
              Object.fromEntries(
                (resumenLikes ?? []).map((fila) => [
                  fila.comentario_id,
                  Number(fila.total),
                ]),
              ),
            );
          }
        }
      }

      if (!respuestaObras.error) {
        setTitulosObras(
          Object.fromEntries(
            (respuestaObras.data ?? []).map((obra) => [String(obra.id), obra.titulo]),
          ),
        );
      }

      setCargando(false);
    };

    cargarComentarios();

    return () => {
      componenteActivo = false;
    };
  }, []);

  const eliminarComentario = async (comentario) => {
    const confirmado = window.confirm(
      `¿Eliminar el comentario de ${comentario.nombre}?`,
    );

    if (!confirmado) return;

    setEliminando(comentario.id);
    setError("");

    const { error: errorEliminacion } = await supabase
      .from("comentarios_obras")
      .delete()
      .eq("id", comentario.id);

    if (errorEliminacion) {
      setError(`No se pudo eliminar el comentario: ${errorEliminacion.message}`);
    } else {
      setComentarios((comentariosActuales) =>
        comentariosActuales.filter(
          (comentarioActual) => comentarioActual.id !== comentario.id,
        ),
      );
    }

    setEliminando(null);
  };

  const formatearFechaComentario = (fecha) =>
    new Intl.DateTimeFormat("es-CO", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(fecha));

  const guardarRespuesta = async (comentario) => {
    const respuesta = String(
      respuestas[comentario.id] ?? comentario.respuesta_admin ?? "",
    ).trim();

    if (respuesta.length > 1000) {
      setError("La respuesta no puede superar los 1000 caracteres.");
      return;
    }

    setGuardandoRespuesta(comentario.id);
    setError("");

    const respondidoAt = respuesta ? new Date().toISOString() : null;
    const { data, error: errorRespuesta } = await supabase
      .from("comentarios_obras")
      .update({
        respuesta_admin: respuesta || null,
        respondido_at: respondidoAt,
      })
      .eq("id", comentario.id)
      .select(
        "id, obra_id, nombre, contenido, created_at, respuesta_admin, respondido_at",
      )
      .single();

    if (errorRespuesta) {
      setError(`No se pudo guardar la respuesta: ${errorRespuesta.message}`);
    } else {
      setComentarios((comentariosActuales) =>
        comentariosActuales.map((comentarioActual) =>
          comentarioActual.id === data.id ? data : comentarioActual,
        ),
      );
      setRespuestas((estadoActual) => ({
        ...estadoActual,
        [comentario.id]: data.respuesta_admin ?? "",
      }));
    }

    setGuardandoRespuesta(null);
  };

  return (
    <section className="gestor-obras gestor-comentarios">
      <div className="gestor-encabezado">
        <div>
          <span className="admin-etiqueta">COMUNIDAD</span>
          <h2>Administrar comentarios</h2>
        </div>
        <p>
          {comentarios.length}{" "}
          {comentarios.length === 1 ? "comentario" : "comentarios"}
        </p>
      </div>

      {error && (
        <p className="formulario-mensaje error mensaje-gestor" role="alert">
          {error}
        </p>
      )}

      {cargando ? (
        <div className="comentarios-admin-vacio">Cargando comentarios...</div>
      ) : comentarios.length === 0 ? (
        <div className="comentarios-admin-vacio">
          <h3>Aún no hay comentarios</h3>
          <p>Los comentarios publicados aparecerán aquí.</p>
        </div>
      ) : (
        <div className="lista-comentarios-admin">
          {comentarios.map((comentario) => (
            <article className="comentario-admin" key={comentario.id}>
              <div className="comentario-admin-cabecera">
                <div>
                  <strong>{comentario.nombre}</strong>
                  <span>
                    En {titulosObras[comentario.obra_id] ?? "Obra eliminada"}
                  </span>
                </div>
                <time dateTime={comentario.created_at}>
                  {formatearFechaComentario(comentario.created_at)}
                </time>
              </div>

              <p>{comentario.contenido}</p>

              <span className="likes-comentario-admin">
                ♥ {conteosLikes[comentario.id] ?? 0} Me gusta
              </span>

              <div className="respuesta-admin-editor">
                <label htmlFor={`respuesta-${comentario.id}`}>
                  Respuesta de DreamSan
                </label>
                <textarea
                  id={`respuesta-${comentario.id}`}
                  rows="3"
                  maxLength="1000"
                  value={
                    respuestas[comentario.id] ?? comentario.respuesta_admin ?? ""
                  }
                  onChange={(evento) =>
                    setRespuestas((estadoActual) => ({
                      ...estadoActual,
                      [comentario.id]: evento.target.value,
                    }))
                  }
                  placeholder="Escribe una respuesta pública..."
                />
                <button
                  type="button"
                  disabled={guardandoRespuesta === comentario.id}
                  onClick={() => guardarRespuesta(comentario)}
                >
                  {guardandoRespuesta === comentario.id
                    ? "Guardando..."
                    : comentario.respuesta_admin
                      ? "Actualizar respuesta"
                      : "Responder"}
                </button>
              </div>

              <button
                type="button"
                disabled={eliminando === comentario.id}
                onClick={() => eliminarComentario(comentario)}
              >
                {eliminando === comentario.id ? "Eliminando..." : "Eliminar"}
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function FormularioObra({ onObraCreada }) {
  const inputImagen = useRef(null);
  const [imagen, setImagen] = useState(null);
  const [vistaPrevia, setVistaPrevia] = useState("");
  const [arrastrando, setArrastrando] = useState(false);
  const [fecha, setFecha] = useState(obtenerFechaActual());
  const [publicada, setPublicada] = useState(true);
  const [destacada, setDestacada] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [tipoMensaje, setTipoMensaje] = useState("");

  useEffect(() => {
    if (!imagen) {
      setVistaPrevia("");
      return undefined;
    }

    const url = URL.createObjectURL(imagen);
    setVistaPrevia(url);

    return () => URL.revokeObjectURL(url);
  }, [imagen]);

  const mostrarMensaje = (texto, tipo = "error") => {
    setMensaje(texto);
    setTipoMensaje(tipo);
  };

  const validarImagen = (archivo) => {
    if (!archivo || archivo.size === 0) {
      mostrarMensaje("Debes seleccionar una imagen.");
      return false;
    }

    if (!FORMATOS_PERMITIDOS[archivo.type]) {
      mostrarMensaje("La imagen debe ser JPG, PNG o WebP.");
      return false;
    }

    if (archivo.size > MAXIMO_IMAGEN) {
      mostrarMensaje("La imagen no puede superar los 30 MB.");
      return false;
    }

    return true;
  };

  const seleccionarImagen = (archivo) => {
    setMensaje("");
    setTipoMensaje("");

    if (validarImagen(archivo)) {
      setImagen(archivo);
    }
  };

  const soltarImagen = (evento) => {
    evento.preventDefault();
    setArrastrando(false);
    seleccionarImagen(evento.dataTransfer.files?.[0]);
  };

  const publicarObra = async (evento) => {
    evento.preventDefault();

    if (!validarImagen(imagen)) return;

    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    setGuardando(true);
    setMensaje("");
    setTipoMensaje("");

    let imagenPath = null;

    try {
      const {
        data: { user },
        error: errorUsuario,
      } = await supabase.auth.getUser();

      if (errorUsuario || !user) {
        throw new Error("Tu sesión venció. Vuelve a iniciar sesión.");
      }

      mostrarMensaje("Optimizando la imagen a WebP...", "proceso");
      const imagenOptimizada = await convertirAWebp(imagen);

      if (imagenOptimizada.size > MAXIMO_IMAGEN) {
        throw new Error(
          "La imagen convertida continúa superando los 30 MB. Intenta exportarla con menor resolución.",
        );
      }

      mostrarMensaje(
        `Imagen optimizada: ${(imagen.size / 1024 / 1024).toFixed(2)} MB → ${(
          imagenOptimizada.size /
          1024 /
          1024
        ).toFixed(2)} MB en WebP.`,
        "proceso",
      );

      imagenPath = `${user.id}/${crypto.randomUUID()}.webp`;

      const { error: errorImagen } = await supabase.storage
        .from("obras")
        .upload(imagenPath, imagenOptimizada, {
          contentType: "image/webp",
          cacheControl: "3600",
          upsert: false,
        });

      if (errorImagen) {
        throw new Error(`No se pudo subir la imagen: ${errorImagen.message}`);
      }

      const { error: errorObra } = await supabase.from("obras").insert({
        titulo: String(datos.get("titulo")).trim(),
        artista: "DreamSan",
        categoria: String(datos.get("categoria") || "Ilustración"),
        descripcion: String(datos.get("descripcion")).trim(),
        imagen_path: imagenPath,
        fecha_publicacion: fecha,
        destacada,
        publicada,
      });

      if (errorObra) {
        await supabase.storage.from("obras").remove([imagenPath]);
        throw new Error(`No se pudo guardar la obra: ${errorObra.message}`);
      }

      formulario.reset();
      setImagen(null);
      setFecha(obtenerFechaActual());
      setPublicada(true);
      setDestacada(false);
      mostrarMensaje("La obra se publicó correctamente.", "exito");
      onObraCreada?.();
    } catch (error) {
      mostrarMensaje(error.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section className="formulario-obra">
      <div className="formulario-obra-titulo">
        <div>
          <span className="admin-etiqueta">NUEVA PUBLICACIÓN</span>
          <h2>Agrega una nueva obra</h2>
        </div>
        <p>
          Completa la información y revisa cómo se verá la imagen antes de
          publicarla.
        </p>
      </div>

      <form className="editor-publicacion" onSubmit={publicarObra}>
        <section className="columna-imagen" aria-label="Imagen de la obra">
          <div className="encabezado-bloque">
            <span className="numero-bloque">01</span>
            <div>
              <h3>Imagen principal</h3>
              <p>Será la protagonista de la publicación.</p>
            </div>
          </div>

          <div
            className={`zona-carga ${vistaPrevia ? "con-imagen" : ""} ${
              arrastrando ? "arrastrando" : ""
            }`}
            onClick={() => inputImagen.current?.click()}
            onDragEnter={(evento) => {
              evento.preventDefault();
              setArrastrando(true);
            }}
            onDragOver={(evento) => evento.preventDefault()}
            onDragLeave={() => setArrastrando(false)}
            onDrop={soltarImagen}
            onKeyDown={(evento) => {
              if (evento.key === "Enter" || evento.key === " ") {
                inputImagen.current?.click();
              }
            }}
            role="button"
            tabIndex="0"
          >
            <input
              ref={inputImagen}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(evento) => seleccionarImagen(evento.target.files?.[0])}
              tabIndex="-1"
            />

            {vistaPrevia ? (
              <>
                <img src={vistaPrevia} alt="Vista previa de la obra" />
                <div className="cambiar-imagen">
                  <span>Cambiar imagen</span>
                </div>
              </>
            ) : (
              <div className="zona-carga-vacia">
                <span className="icono-imagen">
                  <IconoImagen />
                </span>
                <strong>Arrastra tu obra aquí</strong>
                <span>o haz clic para explorar tus archivos</span>
                <small>JPG, PNG o WebP · máximo 30 MB</small>
                <small>Conversión automática a WebP en alta calidad</small>
              </div>
            )}
          </div>

          {imagen && (
            <div className="archivo-seleccionado">
              <span>{imagen.name}</span>
              <small>{(imagen.size / 1024 / 1024).toFixed(2)} MB</small>
            </div>
          )}
        </section>

        <div className="columna-editor">
          <section className="bloque-editor">
            <div className="encabezado-bloque">
              <span className="numero-bloque">02</span>
              <div>
                <h3>Información de la obra</h3>
                <p>Cuenta la historia detrás de la pieza.</p>
              </div>
            </div>

            <div className="campos-editor">
              <label className="campo campo-completo">
                <span>Título de la obra</span>
                <input
                  name="titulo"
                  type="text"
                  maxLength="150"
                  placeholder="Ej. Jardín de medianoche"
                  required
                />
              </label>

              <label className="campo campo-completo">
                <span>Categoría</span>
                <select name="categoria" defaultValue="Ilustración" required>
                  {CATEGORIAS_OBRA.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>

              <label className="campo campo-completo">
                <span>Descripción</span>
                <textarea
                  name="descripcion"
                  rows="5"
                  maxLength="2000"
                  placeholder="Describe la inspiración, el proceso o la historia de esta obra..."
                />
              </label>

              <label className="campo campo-completo">
                <span>Fecha de publicación</span>
                <input
                  name="fecha_publicacion"
                  type="date"
                  value={fecha}
                  onChange={(evento) => setFecha(evento.target.value)}
                  required
                />
              </label>
            </div>
          </section>

          <section className="bloque-editor bloque-ajustes">
            <div className="encabezado-bloque">
              <span className="numero-bloque">03</span>
              <div>
                <h3>Ajustes de publicación</h3>
                <p>Decide cómo aparecerá en la galería.</p>
              </div>
            </div>

            <div className="lista-ajustes">
              <label className="ajuste-publicacion">
                <span>
                  <strong>Publicar ahora</strong>
                  <small>La obra será visible en la galería pública.</small>
                </span>
                <input
                  name="publicada"
                  type="checkbox"
                  checked={publicada}
                  onChange={(evento) => setPublicada(evento.target.checked)}
                />
                <i aria-hidden="true" />
              </label>

              <label className="ajuste-publicacion">
                <span>
                  <strong>Destacar obra</strong>
                  <small>Aparecerá con mayor protagonismo en la portada.</small>
                </span>
                <input
                  name="destacada"
                  type="checkbox"
                  checked={destacada}
                  onChange={(evento) => setDestacada(evento.target.checked)}
                />
                <i aria-hidden="true" />
              </label>
            </div>
          </section>

          {mensaje && (
            <p className={`formulario-mensaje ${tipoMensaje}`} role="status">
              {mensaje}
            </p>
          )}

          <div className="acciones-formulario">
            <span>
              {publicada
                ? "Se publicará inmediatamente"
                : "Se guardará como borrador"}
            </span>
            <button
              className="boton-publicar"
              type="submit"
              disabled={guardando}
            >
              {guardando ? "Optimizando y publicando..." : "Publicar obra"}
              {!guardando && <span aria-hidden="true">→</span>}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}

function Admin() {
  const audioDedicatoriaRef = useRef(null);
  const [sesion, setSesion] = useState(null);
  const [verificando, setVerificando] = useState(true);
  const [correo, setCorreo] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [cargando, setCargando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [modoRecuperar, setModoRecuperar] = useState(false);
  const [cambiandoContrasena, setCambiandoContrasena] = useState(false);
  const [nuevaContrasena, setNuevaContrasena] = useState("");
  const [confirmarContrasena, setConfirmarContrasena] = useState("");
  const [avisoRecuperacion, setAvisoRecuperacion] = useState("");
  const [vistaPanel, setVistaPanel] = useState("obras");
  const [actualizacionObras, setActualizacionObras] = useState(0);
  const [dedicatoriaAbierta, setDedicatoriaAbierta] = useState(false);
  const [audioSonando, setAudioSonando] = useState(false);

  const abrirDedicatoria = () => {
    setDedicatoriaAbierta(true);
    const audio = audioDedicatoriaRef.current;
    if (!audio) return;

    audio.currentTime = AUDIO_INICIO_SEG;
    audio.volume = 0.45;
    audio
      .play()
      .then(() => setAudioSonando(true))
      .catch(() => setAudioSonando(false));
  };

  const cerrarDedicatoria = () => {
    setDedicatoriaAbierta(false);
    const audio = audioDedicatoriaRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = AUDIO_INICIO_SEG;
    }
    setAudioSonando(false);
  };

  const alternarAudioDedicatoria = () => {
    const audio = audioDedicatoriaRef.current;
    if (!audio) return;

    if (audio.paused) {
      if (AUDIO_FIN_SEG && audio.currentTime >= AUDIO_FIN_SEG) {
        audio.currentTime = AUDIO_INICIO_SEG;
      }
      audio
        .play()
        .then(() => setAudioSonando(true))
        .catch(() => setAudioSonando(false));
    } else {
      audio.pause();
      setAudioSonando(false);
    }
  };

  const controlarBucleAudio = () => {
    const audio = audioDedicatoriaRef.current;
    if (!audio) return;

    if (AUDIO_FIN_SEG && audio.currentTime >= AUDIO_FIN_SEG) {
      audio.currentTime = AUDIO_INICIO_SEG;
      audio.play().catch(() => {});
    }
  };

  useEffect(() => {
    let componenteActivo = true;

    const comprobarSesion = async () => {
      const { data } = await supabase.auth.getSession();

      if (componenteActivo) {
        setSesion(data.session);
        setVerificando(false);
      }
    };

    comprobarSesion();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((evento, nuevaSesion) => {
      setSesion(nuevaSesion);
      setVerificando(false);

      if (evento === "PASSWORD_RECOVERY") {
        setCambiandoContrasena(true);
        setModoRecuperar(false);
        setMensaje("");
        setAvisoRecuperacion("");
      }
    });

    return () => {
      componenteActivo = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!dedicatoriaAbierta) return undefined;

    const cerrarConEscape = (evento) => {
      if (evento.key === "Escape") {
        cerrarDedicatoria();
      }
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", cerrarConEscape);

    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", cerrarConEscape);
    };
  }, [dedicatoriaAbierta]);

  const iniciarSesion = async (evento) => {
    evento.preventDefault();
    setCargando(true);
    setMensaje("");
    setAvisoRecuperacion("");

    const { data, error } = await supabase.auth.signInWithPassword({
      email: correo,
      password: contrasena,
    });

    if (error) {
      setMensaje("El correo o la contraseña son incorrectos.");
      setCargando(false);
      return;
    }

    if (data.user.id !== DREAMSAN_UID) {
      await supabase.auth.signOut();
      setMensaje("Esta cuenta no tiene permiso para administrar la galería.");
      setCargando(false);
      return;
    }

    setCorreo("");
    setContrasena("");
    setCargando(false);
  };

  const enviarRecuperacion = async (evento) => {
    evento.preventDefault();
    setCargando(true);
    setMensaje("");
    setAvisoRecuperacion("");

    const { error } = await supabase.auth.resetPasswordForEmail(correo.trim(), {
      redirectTo: `${window.location.origin}/admin`,
    });

    if (error) {
      setMensaje(`No se pudo enviar el correo: ${error.message}`);
    } else {
      setAvisoRecuperacion(
        "Te enviamos un enlace a tu correo para restablecer tu contraseña. Revisa también spam.",
      );
    }

    setCargando(false);
  };

  const guardarNuevaContrasena = async (evento) => {
    evento.preventDefault();
    setMensaje("");
    setAvisoRecuperacion("");

    if (nuevaContrasena.length < 6) {
      setMensaje("La contraseña debe tener al menos 6 caracteres.");
      return;
    }

    if (nuevaContrasena !== confirmarContrasena) {
      setMensaje("Las contraseñas no coinciden.");
      return;
    }

    setCargando(true);

    const { error } = await supabase.auth.updateUser({
      password: nuevaContrasena,
    });

    if (error) {
      setMensaje(`No se pudo actualizar la contraseña: ${error.message}`);
    } else {
      setNuevaContrasena("");
      setConfirmarContrasena("");
      setCambiandoContrasena(false);
      setAvisoRecuperacion("Contraseña actualizada correctamente.");
    }

    setCargando(false);
  };

  const cerrarSesion = async () => {
    await supabase.auth.signOut();
  };

  if (verificando) {
    return (
      <main className="admin">
        <p className="admin-cargando">Verificando sesión...</p>
      </main>
    );
  }

  if (cambiandoContrasena) {
    return (
      <main className="admin">
        <section className="admin-login">
          <span className="admin-etiqueta">SEGURIDAD</span>
          <h1>Nueva contraseña</h1>
          <p>Escribe tu nueva contraseña para volver a entrar al panel.</p>

          <form onSubmit={guardarNuevaContrasena}>
            <label>
              Nueva contraseña
              <input
                type="password"
                value={nuevaContrasena}
                onChange={(evento) => setNuevaContrasena(evento.target.value)}
                placeholder="Mínimo 6 caracteres"
                minLength="6"
                autoComplete="new-password"
                required
              />
            </label>

            <label>
              Confirmar contraseña
              <input
                type="password"
                value={confirmarContrasena}
                onChange={(evento) =>
                  setConfirmarContrasena(evento.target.value)
                }
                placeholder="Repite la contraseña"
                minLength="6"
                autoComplete="new-password"
                required
              />
            </label>

            {mensaje && <p className="admin-error">{mensaje}</p>}

            <button type="submit" disabled={cargando}>
              {cargando ? "Guardando..." : "Guardar nueva contraseña"}
            </button>
          </form>
        </section>
      </main>
    );
  }

  if (sesion?.user.id === DREAMSAN_UID) {
    return (
      <main className="admin admin-autenticado">
        <section className="admin-panel">
          <header className="admin-panel-encabezado">
            <div>
              <span className="admin-etiqueta">ESTUDIO DIGITAL</span>
              <h1>DreamSan</h1>
              <p>Crea y administra las obras de tu pasarela.</p>
              <small className="version-panel">{VERSION_PANEL}</small>
            </div>

            <div className="acciones-panel">
              <button
                className="boton-dedicatoria"
                type="button"
                onClick={abrirDedicatoria}
              >
                Dedicatoria
              </button>
              <a href="/">Ver galería</a>
              <button
                className="boton-sesion"
                type="button"
                onClick={cerrarSesion}
              >
                Cerrar sesión
              </button>
            </div>
          </header>

          <nav className="navegacion-panel" aria-label="Secciones del panel">
            <button
              className={vistaPanel === "obras" ? "activo" : ""}
              type="button"
              onClick={() => setVistaPanel("obras")}
            >
              Administrar obras
            </button>
            <button
              className={vistaPanel === "crear" ? "activo" : ""}
              type="button"
              onClick={() => setVistaPanel("crear")}
            >
              Nueva obra
            </button>
            <button
              className={vistaPanel === "comentarios" ? "activo" : ""}
              type="button"
              onClick={() => setVistaPanel("comentarios")}
            >
              Comentarios
            </button>
          </nav>

          {vistaPanel === "obras" ? (
            <GestorObras actualizacion={actualizacionObras} />
          ) : vistaPanel === "comentarios" ? (
            <GestorComentarios />
          ) : (
            <FormularioObra
              onObraCreada={() => {
                setActualizacionObras((valor) => valor + 1);
                setVistaPanel("obras");
              }}
            />
          )}
        </section>

        <audio
          ref={audioDedicatoriaRef}
          src={AUDIO_DEDICATORIA}
          loop
          preload="auto"
          onTimeUpdate={controlarBucleAudio}
        />

        {dedicatoriaAbierta && (
          <div
            className="modal-dedicatoria"
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-dedicatoria"
            onClick={cerrarDedicatoria}
          >
            <article
              className="carta-gotica"
              onClick={(evento) => evento.stopPropagation()}
            >
              <button
                className="carta-gotica-audio"
                type="button"
                onClick={alternarAudioDedicatoria}
                aria-label={
                  audioSonando ? "Pausar música" : "Reproducir música"
                }
                title={audioSonando ? "Pausar música" : "Reproducir música"}
              >
                {audioSonando ? "♪" : "✕♪"}
              </button>

              <button
                className="carta-gotica-cerrar"
                type="button"
                onClick={cerrarDedicatoria}
                aria-label="Cerrar dedicatoria"
              >
                ×
              </button>

              <div className="carta-gotica-marco">
                <EsquinaGotica posicion="esquina-si" />
                <EsquinaGotica posicion="esquina-sd" />
                <EsquinaGotica posicion="esquina-ii" />
                <EsquinaGotica posicion="esquina-id" />

                <span className="carta-ornamento" aria-hidden="true">
                  ✦ ─── ❦ ─── ✦
                </span>
                <h2 id="titulo-dedicatoria">Para Camila</h2>

                <div className="carta-gotica-cuerpo">
                  <p>
                    La tinta con la que te escribo tiene la misma espesura que la
                    niebla que cae cuando muere la medianoche, pero dudo que
                    logre hacerle justicia a la única calidez que este cuerpo mío
                    aún es capaz de recordar.
                  </p>
                  <p>
                    Camila, existe una melancolía dulce y fatal en quererte. Es
                    como caminar bajo una lluvia interminable y gris, sabiendo
                    que el frío cala hasta los huesos, pero sintiendo que cada
                    gota es una caricia tuya. En un mundo que parece desmoronarse
                    en silencio, amar se siente como un pecado hermoso, una
                    condena que acepto con los ojos cerrados. Eres la flor pálida
                    que insiste en brotar entre las ruinas, la única melodía
                    capaz de silenciar el ruido de mis propias sombras.
                  </p>
                  <p>
                    Dicen que la oscuridad lo consume todo, pero no conocen la
                    fuerza de un corazón que late al borde del abismo. Lo que
                    siento por ti tiene el peso de lo eterno y la fragilidad de
                    un suspiro: es una devoción que duele de tan intensa, como si
                    nuestras almas llevaran siglos buscándose entre la bruma y el
                    invierno. Y sin importar en cuántas vidas me toque despertar,
                    ni cuántas cosas o personas intenten reclamar mi tiempo a la
                    vez, tú siempre serás mi primera y única elección por encima
                    de todo y de todos. El resto del mundo es apenas un murmullo
                    lejano comparado con tu presencia; si el cielo decidiera
                    desplomarse hoy mismo, me bastaría con sostener tu mano
                    mientras todo se apaga, sabiendo que en tu mirada encontré mi
                    único refugio.
                  </p>
                  <p>
                    No esperes de mí promesas luminosas ni días sin tormenta,
                    porque mi naturaleza siempre ha pertenecido a la penumbra.
                    Pero ten la certeza de que, incluso cuando las luces se
                    extingan y solo quede el eco de nuestras voces en la
                    oscuridad, mi amor seguirá ardiendo por ti más allá de la
                    muerte.
                  </p>
                </div>

                <footer className="carta-gotica-firma">
                  <p>Tuyo, en esta vida y en las sombras que vengan,</p>
                  <strong>Alejo</strong>
                  <span className="sello-lacre" aria-hidden="true">
                    A
                  </span>
                </footer>
              </div>
            </article>
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="admin">
      <section className="admin-login">
        <span className="admin-etiqueta">
          {modoRecuperar ? "RECUPERAR ACCESO" : "PANEL PRIVADO"}
        </span>
        <h1>DreamSan</h1>
        <p>
          {modoRecuperar
            ? "Ingresa tu correo y te enviaremos un enlace para crear una nueva contraseña."
            : "Inicia sesión para publicar y administrar las obras de Pasarela Mila."}
        </p>

        {modoRecuperar ? (
          <form onSubmit={enviarRecuperacion}>
            <label>
              Correo electrónico
              <input
                type="email"
                value={correo}
                onChange={(evento) => setCorreo(evento.target.value)}
                placeholder="correo@ejemplo.com"
                autoComplete="email"
                required
              />
            </label>

            {mensaje && <p className="admin-error">{mensaje}</p>}
            {avisoRecuperacion && (
              <p className="formulario-mensaje exito">{avisoRecuperacion}</p>
            )}

            <button type="submit" disabled={cargando}>
              {cargando ? "Enviando..." : "Enviar enlace de recuperación"}
            </button>

            <button
              type="button"
              className="boton-enlace-admin"
              onClick={() => {
                setModoRecuperar(false);
                setMensaje("");
                setAvisoRecuperacion("");
              }}
            >
              Volver a iniciar sesión
            </button>
          </form>
        ) : (
          <form onSubmit={iniciarSesion}>
            <label>
              Correo electrónico
              <input
                type="email"
                value={correo}
                onChange={(evento) => setCorreo(evento.target.value)}
                placeholder="correo@ejemplo.com"
                autoComplete="email"
                required
              />
            </label>

            <label>
              Contraseña
              <input
                type="password"
                value={contrasena}
                onChange={(evento) => setContrasena(evento.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                required
              />
            </label>

            {mensaje && <p className="admin-error">{mensaje}</p>}
            {avisoRecuperacion && (
              <p className="formulario-mensaje exito">{avisoRecuperacion}</p>
            )}

            <button type="submit" disabled={cargando}>
              {cargando ? "Ingresando..." : "Iniciar sesión"}
            </button>

            <button
              type="button"
              className="boton-enlace-admin"
              onClick={() => {
                setModoRecuperar(true);
                setMensaje("");
                setAvisoRecuperacion("");
              }}
            >
              ¿Olvidaste tu contraseña?
            </button>
          </form>
        )}

        <a href="/">← Volver a la galería</a>
      </section>
    </main>
  );
}

export default Admin;