import { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import "./App.css";

const CATEGORIAS = ["Todo", "Ilustración", "Fotografía", "Arte Digital"];

const formatearFecha = (fecha) => {
  if (!fecha) return "";

  return new Intl.DateTimeFormat("es-CO", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${fecha}T00:00:00Z`));
};

const formatearFechaComentario = (fecha) =>
  new Intl.DateTimeFormat("es-CO", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(fecha));

const convertirObra = (obra) => ({
  ...obra,
  categoria: obra.categoria || "Ilustración",
  fecha: formatearFecha(obra.fecha_publicacion),
  imagen: supabase.storage
    .from("obras")
    .getPublicUrl(obra.imagen_path).data.publicUrl,
});

const obtenerVisitanteId = () => {
  const clave = "pasarela-visitante-id";
  const existente = window.localStorage.getItem(clave);

  if (existente) return existente;

  const nuevoId = crypto.randomUUID();
  window.localStorage.setItem(clave, nuevoId);
  return nuevoId;
};

const convertirImagenAPng = (archivoOrigen) =>
  new Promise((resolve, reject) => {
    const imagen = new Image();
    const urlOrigen = URL.createObjectURL(archivoOrigen);

    imagen.onload = () => {
      const canvas = document.createElement("canvas");
      const contexto = canvas.getContext("2d");

      if (!contexto) {
        URL.revokeObjectURL(urlOrigen);
        reject(new Error("El navegador no pudo convertir la imagen."));
        return;
      }

      canvas.width = imagen.naturalWidth;
      canvas.height = imagen.naturalHeight;
      contexto.drawImage(imagen, 0, 0);
      URL.revokeObjectURL(urlOrigen);

      canvas.toBlob(
        (archivoPng) => {
          if (archivoPng) {
            resolve(archivoPng);
          } else {
            reject(new Error("No fue posible crear el archivo PNG."));
          }
        },
        "image/png",
      );
    };

    imagen.onerror = () => {
      URL.revokeObjectURL(urlOrigen);
      reject(new Error("No se pudo leer la imagen para convertirla a PNG."));
    };

    imagen.src = urlOrigen;
  });

function App() {
  const [obras, setObras] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [obraSeleccionada, setObraSeleccionada] = useState(null);
  const [likes, setLikes] = useState({});
  const [conteosLikes, setConteosLikes] = useState({});
  const [likesProcesando, setLikesProcesando] = useState({});
  const [visitanteId, setVisitanteId] = useState(obtenerVisitanteId);
  const [visitanteNombre, setVisitanteNombre] = useState(
    () => window.localStorage.getItem("pasarela-visitante-nombre") || "",
  );
  const [modalLoginAbierto, setModalLoginAbierto] = useState(false);
  const [nombreLogin, setNombreLogin] = useState("");
  const [cargandoLogin, setCargandoLogin] = useState(false);
  const [errorLogin, setErrorLogin] = useState("");
  const [informacionVisible, setInformacionVisible] = useState(false);
  const [infoTarjetaVisible, setInfoTarjetaVisible] = useState(null);
  const [indicePortada, setIndicePortada] = useState(0);
  const [pasarelaActiva, setPasarelaActiva] = useState(false);
  const [indicePasarela, setIndicePasarela] = useState(0);
  const [pasarelaPausada, setPasarelaPausada] = useState(false);
  const [pasarelaInfoVisible, setPasarelaInfoVisible] = useState(true);
  const [comentariosVisibles, setComentariosVisibles] = useState(false);
  const [comentarios, setComentarios] = useState([]);
  const [cargandoComentarios, setCargandoComentarios] = useState(false);
  const [enviandoComentario, setEnviandoComentario] = useState(false);
  const [errorComentarios, setErrorComentarios] = useState("");
  const [avisoComentario, setAvisoComentario] = useState("");
  const [likesComentarios, setLikesComentarios] = useState({});
  const [conteosLikesComentarios, setConteosLikesComentarios] = useState({});
  const [likesComentariosProcesando, setLikesComentariosProcesando] = useState({});
  const [descargando, setDescargando] = useState(null);
  const [categoriaActiva, setCategoriaActiva] = useState("Todo");
  const [soloFavoritos, setSoloFavoritos] = useState(false);

  const obrasPortada = [...obras]
    .sort((obraA, obraB) => {
      const fechaA = new Date(
        obraA.fecha_publicacion
          ? `${obraA.fecha_publicacion}T00:00:00Z`
          : obraA.created_at,
      ).getTime();
      const fechaB = new Date(
        obraB.fecha_publicacion
          ? `${obraB.fecha_publicacion}T00:00:00Z`
          : obraB.created_at,
      ).getTime();

      return fechaB - fechaA;
    })
    .slice(0, 4);
  const obraPortada = obrasPortada[indicePortada];
  const obraPasarela = obras[indicePasarela];

  const obrasFiltradas = obras.filter((obra) => {
    const coincideCategoria =
      categoriaActiva === "Todo" || obra.categoria === categoriaActiva;
    const coincideFavorito = !soloFavoritos || Boolean(likes[obra.id]);
    return coincideCategoria && coincideFavorito;
  });

  useEffect(() => {
    const cargarObras = async () => {
      setCargando(true);
      setError("");

      const { data, error: errorConsulta } = await supabase
        .from("obras")
        .select(
          "id, titulo, artista, descripcion, categoria, imagen_path, fecha_publicacion, destacada, created_at",
        )
        .eq("publicada", true)
        .order("destacada", { ascending: false })
        .order("fecha_publicacion", { ascending: false })
        .order("created_at", { ascending: false });

      if (errorConsulta) {
        setError("No fue posible cargar la galería. Intenta nuevamente.");
        setObras([]);
      } else {
        const obrasCargadas = (data ?? []).map(convertirObra);
        setObras(obrasCargadas);

        if (obrasCargadas.length > 0) {
          const { data: resumenLikes } = await supabase.rpc("obtener_likes", {
            p_obras: obrasCargadas.map((obra) => String(obra.id)),
            p_visitante_id: visitanteId,
          });

          setLikes(
            Object.fromEntries(
              (resumenLikes ?? []).map((fila) => [fila.obra_id, fila.activo]),
            ),
          );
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

      setIndicePortada(0);
      setCargando(false);
    };

    cargarObras();
  }, [visitanteId]);

  useEffect(() => {
    if (obrasPortada.length <= 1) return undefined;

    const intervalo = window.setInterval(() => {
      setIndicePortada(
        (indiceActual) => (indiceActual + 1) % obrasPortada.length,
      );
    }, 7000);

    return () => window.clearInterval(intervalo);
  }, [obrasPortada.length]);

  useEffect(() => {
    if (!obraSeleccionada && !pasarelaActiva && !modalLoginAbierto) {
      return undefined;
    }

    const cerrarConEscape = (evento) => {
      if (evento.key === "Escape") {
        if (modalLoginAbierto) {
          setModalLoginAbierto(false);
        } else if (pasarelaActiva) {
          setPasarelaActiva(false);
        } else {
          setObraSeleccionada(null);
        }
      }
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", cerrarConEscape);

    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", cerrarConEscape);
    };
  }, [obraSeleccionada, pasarelaActiva, modalLoginAbierto]);

  useEffect(() => {
    if (!pasarelaActiva || pasarelaPausada || obras.length <= 1) {
      return undefined;
    }

    const intervalo = window.setInterval(() => {
      setIndicePasarela((indiceActual) => (indiceActual + 1) % obras.length);
    }, 5500);

    return () => window.clearInterval(intervalo);
  }, [pasarelaActiva, pasarelaPausada, obras.length]);

  const cambiarPortada = (direccion) => {
    setIndicePortada((indiceActual) => {
      if (direccion === "siguiente") {
        return (indiceActual + 1) % obrasPortada.length;
      }

      return (indiceActual - 1 + obrasPortada.length) % obrasPortada.length;
    });
  };

  const cambiarPasarela = (direccion) => {
    setIndicePasarela((indiceActual) => {
      if (direccion === "siguiente") {
        return (indiceActual + 1) % obras.length;
      }

      return (indiceActual - 1 + obras.length) % obras.length;
    });
  };

  const abrirPasarela = () => {
    const indiceEnColeccion = obras.findIndex(
      (obra) => obra.id === obraPortada.id,
    );
    setIndicePasarela(Math.max(0, indiceEnColeccion));
    setPasarelaPausada(false);
    setPasarelaInfoVisible(true);
    setPasarelaActiva(true);
  };

  const ingresarConNombre = async (evento) => {
    evento.preventDefault();
    const nombreLimpio = nombreLogin.trim();

    if (nombreLimpio.length < 2 || nombreLimpio.length > 40) {
      setErrorLogin("Escribe un nombre de entre 2 y 40 caracteres.");
      return;
    }

    setCargandoLogin(true);
    setErrorLogin("");

    const { data, error: errorRpc } = await supabase.rpc("ingresar_visitante", {
      p_nombre: nombreLimpio,
      p_visitante_actual: visitanteId,
    });

    const resultado = Array.isArray(data) ? data[0] : data;

    if (errorRpc || !resultado) {
      setErrorLogin("No se pudo iniciar sesión. Intenta nuevamente.");
    } else {
      window.localStorage.setItem("pasarela-visitante-id", resultado.id);
      window.localStorage.setItem("pasarela-visitante-nombre", resultado.nombre);
      setVisitanteId(resultado.id);
      setVisitanteNombre(resultado.nombre);
      setNombreLogin("");
      setModalLoginAbierto(false);
    }

    setCargandoLogin(false);
  };

  const cerrarSesionVisitante = () => {
    const nuevoAnonimo = crypto.randomUUID();
    window.localStorage.setItem("pasarela-visitante-id", nuevoAnonimo);
    window.localStorage.removeItem("pasarela-visitante-nombre");
    setVisitanteId(nuevoAnonimo);
    setVisitanteNombre("");
  };

  const darLike = async (id) => {
    if (likesProcesando[id]) return;

    setLikesProcesando((estadoActual) => ({ ...estadoActual, [id]: true }));

    const { data, error: errorLike } = await supabase.rpc("alternar_like", {
      p_obra_id: String(id),
      p_visitante_id: visitanteId,
    });

    const resultado = Array.isArray(data) ? data[0] : data;

    if (!errorLike && resultado) {
      setLikes((estadoActual) => ({
        ...estadoActual,
        [id]: resultado.activo,
      }));
      setConteosLikes((estadoActual) => ({
        ...estadoActual,
        [id]: Number(resultado.total),
      }));
    }

    setLikesProcesando((estadoActual) => ({ ...estadoActual, [id]: false }));
  };

  const abrirObra = (obra) => {
    setObraSeleccionada(obra);
    setInformacionVisible(false);
    setComentariosVisibles(false);
    setComentarios([]);
    setErrorComentarios("");
    setAvisoComentario("");
  };

  const cargarComentarios = async (obraId) => {
    setCargandoComentarios(true);
    setErrorComentarios("");

    const { data, error: errorConsulta } = await supabase
      .from("comentarios_obras")
      .select(
        "id, nombre, contenido, created_at, respuesta_admin, respondido_at",
      )
      .eq("obra_id", String(obraId))
      .order("created_at", { ascending: true });

    if (errorConsulta) {
      setComentarios([]);
      setErrorComentarios("No fue posible cargar los comentarios.");
    } else {
      const comentariosCargados = data ?? [];
      setComentarios(comentariosCargados);

      if (comentariosCargados.length > 0) {
        const { data: resumenComentarios } = await supabase.rpc(
          "obtener_likes_comentarios",
          {
            p_comentarios: comentariosCargados.map((comentario) => comentario.id),
            p_visitante_id: visitanteId,
          },
        );

        setLikesComentarios(
          Object.fromEntries(
            (resumenComentarios ?? []).map((fila) => [
              fila.comentario_id,
              fila.activo,
            ]),
          ),
        );
        setConteosLikesComentarios(
          Object.fromEntries(
            (resumenComentarios ?? []).map((fila) => [
              fila.comentario_id,
              Number(fila.total),
            ]),
          ),
        );
      } else {
        setLikesComentarios({});
        setConteosLikesComentarios({});
      }
    }

    setCargandoComentarios(false);
  };

  const abrirComentarios = (obra) => {
    setObraSeleccionada(obra);
    setInformacionVisible(false);
    setComentariosVisibles(true);
    setAvisoComentario("");
    cargarComentarios(obra.id);
  };

  const alternarComentarios = () => {
    const siguienteEstado = !comentariosVisibles;
    setComentariosVisibles(siguienteEstado);
    setInformacionVisible(false);
    setAvisoComentario("");

    if (siguienteEstado && obraSeleccionada) {
      cargarComentarios(obraSeleccionada.id);
    }
  };

  const enviarComentario = async (evento) => {
    evento.preventDefault();
    setErrorComentarios("");
    setAvisoComentario("");

    if (!visitanteNombre) {
      setErrorLogin("");
      setModalLoginAbierto(true);
      return;
    }

    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    const nombre = visitanteNombre.trim();
    const contenido = String(datos.get("contenido") ?? "").trim();
    const sitioWeb = String(datos.get("sitio_web") ?? "").trim();

    if (sitioWeb) return;

    if (!contenido || contenido.length > 500) {
      setErrorComentarios("El comentario debe tener entre 1 y 500 caracteres.");
      return;
    }

    const ultimoEnvio = Number(
      window.localStorage.getItem("pasarela-ultimo-comentario") ?? 0,
    );

    if (Date.now() - ultimoEnvio < 15000) {
      setErrorComentarios("Espera unos segundos antes de publicar otro comentario.");
      return;
    }

    setEnviandoComentario(true);

    const { data, error: errorEnvio } = await supabase
      .from("comentarios_obras")
      .insert({
        obra_id: String(obraSeleccionada.id),
        nombre,
        contenido,
      })
      .select(
        "id, nombre, contenido, created_at, respuesta_admin, respondido_at",
      )
      .single();

    if (errorEnvio) {
      setErrorComentarios("No fue posible publicar el comentario. Intenta nuevamente.");
    } else {
      setComentarios((comentariosActuales) => [...comentariosActuales, data]);
      setLikesComentarios((estadoActual) => ({
        ...estadoActual,
        [data.id]: false,
      }));
      setConteosLikesComentarios((estadoActual) => ({
        ...estadoActual,
        [data.id]: 0,
      }));
      window.localStorage.setItem(
        "pasarela-ultimo-comentario",
        String(Date.now()),
      );
      formulario.reset();
      setAvisoComentario("Tu comentario se publicó correctamente.");
    }

    setEnviandoComentario(false);
  };

  const darLikeComentario = async (comentarioId) => {
    if (likesComentariosProcesando[comentarioId]) return;

    setLikesComentariosProcesando((estadoActual) => ({
      ...estadoActual,
      [comentarioId]: true,
    }));

    const { data, error: errorLike } = await supabase.rpc(
      "alternar_like_comentario",
      {
        p_comentario_id: comentarioId,
        p_visitante_id: visitanteId,
      },
    );

    const resultado = Array.isArray(data) ? data[0] : data;

    if (!errorLike && resultado) {
      setLikesComentarios((estadoActual) => ({
        ...estadoActual,
        [comentarioId]: resultado.activo,
      }));
      setConteosLikesComentarios((estadoActual) => ({
        ...estadoActual,
        [comentarioId]: Number(resultado.total),
      }));
    }

    setLikesComentariosProcesando((estadoActual) => ({
      ...estadoActual,
      [comentarioId]: false,
    }));
  };

  const descargarObra = async (obra) => {
    if (descargando === obra.id) return;

    setDescargando(obra.id);

    const nombreArchivo =
      obra.titulo
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "") || "obra-dreamsan";

    try {
      const respuesta = await fetch(obra.imagen);

      if (!respuesta.ok) {
        throw new Error("No se pudo preparar la descarga.");
      }

      const archivoOrigen = await respuesta.blob();
      const archivoPng = await convertirImagenAPng(archivoOrigen);
      const urlTemporal = URL.createObjectURL(archivoPng);
      const enlace = document.createElement("a");
      enlace.href = urlTemporal;
      enlace.download = `${nombreArchivo}.png`;
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      window.setTimeout(() => URL.revokeObjectURL(urlTemporal), 1000);
    } catch {
      window.alert(
        "No fue posible convertir esta obra a PNG. Intenta nuevamente desde otro navegador.",
      );
    } finally {
      setDescargando(null);
    }
  };

  const textoPublicaciones = `${obrasFiltradas.length} ${
    obrasFiltradas.length === 1 ? "publicación" : "publicaciones"
  }`;

  return (
    <main>
      <header className="encabezado">
        <a className="logo" href="/">
          PASARELA MILA
        </a>

        <nav>
          <a href="#ultimas">Últimas obras</a>
          <a href="#catalogo">Catálogo</a>
          <span className="artista">DreamSan</span>

          {visitanteNombre ? (
            <div className="usuario-header">
              <span>{visitanteNombre}</span>
              <button
                type="button"
                onClick={cerrarSesionVisitante}
                title="Cambiar de nombre"
              >
                Salir
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="boton-acceso-header"
              onClick={() => {
                setErrorLogin("");
                setModalLoginAbierto(true);
              }}
            >
              Ingresar
            </button>
          )}
        </nav>
      </header>

      {cargando ? (
        <section className="estado-galeria estado-portada">
          <span className="cargador" aria-hidden="true" />
          <p>Cargando galería...</p>
        </section>
      ) : error ? (
        <section className="estado-galeria estado-portada">
          <span className="etiqueta">PASARELA MILA</span>
          <h1>La galería no está disponible</h1>
          <p>{error}</p>
          <button type="button" onClick={() => window.location.reload()}>
            Reintentar
          </button>
        </section>
      ) : obras.length === 0 ? (
        <section className="estado-galeria estado-portada">
          <span className="etiqueta">PASARELA MILA</span>
          <h1>Próximamente</h1>
          <p>La primera obra está por llegar.</p>
        </section>
      ) : (
        <>
          <section id="ultimas" className="portada">
            <img
              key={obraPortada.id}
              className="portada-imagen animacion-portada"
              src={obraPortada.imagen}
              alt={obraPortada.titulo}
            />

            <div className="portada-sombra" />

            <div className="portada-contenido">
              <span className="etiqueta">
                {obraPortada.destacada
                  ? "OBRA DESTACADA"
                  : "ÚLTIMA PUBLICACIÓN"}
              </span>

              <h1>{obraPortada.titulo}</h1>
              <p>
                {obraPortada.categoria} · Una obra original de{" "}
                {obraPortada.artista}
              </p>

              <div className="portada-botones">
                <button
                  type="button"
                  className="boton-principal"
                  onClick={() => abrirObra(obraPortada)}
                >
                  Ver obra
                </button>

                <button
                  type="button"
                  className="boton-pasarela"
                  onClick={abrirPasarela}
                >
                  <span aria-hidden="true">▶</span>
                  Pasarela
                </button>
              </div>
            </div>

            {obrasPortada.length > 1 && (
              <>
                <button
                  type="button"
                  className="flecha-portada flecha-izquierda"
                  onClick={() => cambiarPortada("anterior")}
                  aria-label="Obra anterior"
                >
                  ‹
                </button>

                <button
                  type="button"
                  className="flecha-portada flecha-derecha"
                  onClick={() => cambiarPortada("siguiente")}
                  aria-label="Obra siguiente"
                >
                  ›
                </button>

                <div className="indicadores-portada">
                  {obrasPortada.map((obra, indice) => (
                    <button
                      type="button"
                      key={obra.id}
                      className={
                        indice === indicePortada
                          ? "indicador activo"
                          : "indicador"
                      }
                      onClick={() => setIndicePortada(indice)}
                      aria-label={`Mostrar ${obra.titulo}`}
                    />
                  ))}
                </div>
              </>
            )}
          </section>

          <section id="catalogo" className="catalogo">
            <div className="titulo-seccion">
              <div>
                <span>ARCHIVO DIGITAL</span>
                <h2>Catálogo:</h2>
              </div>

              <p>{textoPublicaciones}</p>
            </div>

            <div className="barra-filtros">
              <div
                className="filtros-categorias"
                role="tablist"
                aria-label="Filtrar por categoría"
              >
                {CATEGORIAS.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={categoriaActiva === cat}
                    className={`pildora-filtro ${
                      categoriaActiva === cat ? "activo" : ""
                    }`}
                    onClick={() => setCategoriaActiva(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className={`filtro-favoritos ${soloFavoritos ? "activo" : ""}`}
                onClick={() => setSoloFavoritos((prev) => !prev)}
                aria-label="Mostrar solo obras con Me gusta"
                aria-pressed={soloFavoritos}
                title="Mis favoritos"
              >
                ♥
              </button>
            </div>

            {obrasFiltradas.length === 0 ? (
              <div className="catalogo-vacio">
                <p>No hay obras en esta sección todavía.</p>
              </div>
            ) : (
              <div className="cuadricula">
                {obrasFiltradas.map((obra) => (
                  <article className="tarjeta" key={obra.id}>
                    <div className="tarjeta-media">
                      <button
                        type="button"
                        className="imagen-boton"
                        onClick={() => abrirObra(obra)}
                        aria-label={`Abrir ${obra.titulo}`}
                      >
                        <img
                          src={obra.imagen}
                          alt={obra.titulo}
                          loading="lazy"
                        />
                      </button>

                      <div
                        className={`informacion-tarjeta-panel ${
                          infoTarjetaVisible === obra.id ? "visible" : ""
                        }`}
                        aria-hidden={infoTarjetaVisible !== obra.id}
                      >
                        <strong>{obra.titulo}</strong>
                        <span>
                          Por {obra.artista} · {obra.categoria}
                        </span>
                        <span>{obra.fecha}</span>
                        {obra.descripcion && <p>{obra.descripcion}</p>}
                      </div>
                    </div>

                    <div className="tarjeta-pie">
                      <div className="tarjeta-texto">
                        <h3 className="tarjeta-titulo">{obra.titulo}</h3>
                        <span className="tarjeta-categoria">
                          {obra.categoria}
                        </span>
                      </div>

                      <div className="tarjeta-acciones">
                        <button
                          type="button"
                          className="boton-info"
                          onClick={() =>
                            setInfoTarjetaVisible((idActual) =>
                              idActual === obra.id ? null : obra.id,
                            )
                          }
                          aria-label={`Mostrar información de ${obra.titulo}`}
                          aria-expanded={infoTarjetaVisible === obra.id}
                        >
                          i
                        </button>

                        <button
                          type="button"
                          className="boton-comentar"
                          onClick={() => abrirComentarios(obra)}
                          aria-label={`Comentar ${obra.titulo}`}
                        >
                          <span
                            className="icono-comentario"
                            aria-hidden="true"
                          />
                        </button>

                        <button
                          type="button"
                          className={`boton-like ${
                            likes[obra.id] ? "activo" : ""
                          }`}
                          onClick={() => darLike(obra.id)}
                          disabled={Boolean(likesProcesando[obra.id])}
                          aria-label={
                            likes[obra.id] ? "Quitar Me gusta" : "Me gusta"
                          }
                          aria-pressed={Boolean(likes[obra.id])}
                        >
                          <span aria-hidden="true">
                            {likes[obra.id] ? "♥" : "♡"}
                          </span>
                          <small>{conteosLikes[obra.id] ?? 0}</small>
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {obraSeleccionada && (
        <div
          className={`visor ${comentariosVisibles ? "comentarios-abiertos" : ""}`}
          role="dialog"
          aria-modal="true"
          aria-label={obraSeleccionada.titulo}
        >
          <button
            type="button"
            className="cerrar"
            onClick={() => setObraSeleccionada(null)}
            aria-label="Cerrar obra"
          >
            ×
          </button>

          <img src={obraSeleccionada.imagen} alt={obraSeleccionada.titulo} />

          <div className="visor-acciones">
            <div className="informacion">
              <button
                type="button"
                className="boton-info"
                onClick={() => {
                  setComentariosVisibles(false);
                  setInformacionVisible((visible) => !visible);
                }}
                aria-expanded={informacionVisible}
                aria-label="Mostrar información de la obra"
              >
                i
              </button>

              <div
                className={`informacion-flotante visor-info ${
                  informacionVisible ? "visible" : ""
                }`}
              >
                <strong>{obraSeleccionada.titulo}</strong>
                <span>
                  Por {obraSeleccionada.artista} · {obraSeleccionada.categoria}
                </span>
                <span>{obraSeleccionada.fecha}</span>
                {obraSeleccionada.descripcion && (
                  <p>{obraSeleccionada.descripcion}</p>
                )}
              </div>
            </div>

            <button
              type="button"
              className={`boton-comentar ${comentariosVisibles ? "activo" : ""}`}
              onClick={alternarComentarios}
              aria-label="Mostrar comentarios"
              aria-expanded={comentariosVisibles}
            >
              <span className="icono-comentario" aria-hidden="true" />
            </button>

            <button
              type="button"
              className="boton-descargar"
              onClick={() => descargarObra(obraSeleccionada)}
              disabled={descargando === obraSeleccionada.id}
              aria-label={`Descargar ${obraSeleccionada.titulo}`}
            >
              <span aria-hidden="true">
                {descargando === obraSeleccionada.id ? "…" : "↓"}
              </span>
            </button>

            <button
              type="button"
              className={`boton-like ${
                likes[obraSeleccionada.id] ? "activo" : ""
              }`}
              onClick={() => darLike(obraSeleccionada.id)}
              disabled={Boolean(likesProcesando[obraSeleccionada.id])}
              aria-label={
                likes[obraSeleccionada.id] ? "Quitar Me gusta" : "Me gusta"
              }
              aria-pressed={Boolean(likes[obraSeleccionada.id])}
            >
              <span aria-hidden="true">
                {likes[obraSeleccionada.id] ? "♥" : "♡"}
              </span>
              <small>{conteosLikes[obraSeleccionada.id] ?? 0}</small>
            </button>
          </div>

          <aside
            className={`comentarios-panel ${comentariosVisibles ? "visible" : ""}`}
            aria-hidden={!comentariosVisibles}
          >
            <div className="comentarios-encabezado">
              <div>
                <span>CONVERSACIÓN</span>
                <h2>Comentarios</h2>
              </div>
              <button
                type="button"
                onClick={() => setComentariosVisibles(false)}
                aria-label="Cerrar comentarios"
              >
                ×
              </button>
            </div>

            <div className="comentarios-lista" aria-live="polite">
              {cargandoComentarios ? (
                <p className="comentarios-estado">Cargando comentarios...</p>
              ) : errorComentarios && comentarios.length === 0 ? (
                <p className="comentarios-estado error">{errorComentarios}</p>
              ) : comentarios.length === 0 ? (
                <div className="comentarios-vacio">
                  <strong>Sé la primera persona en comentar</strong>
                  <p>Comparte lo que te inspira esta obra.</p>
                </div>
              ) : (
                comentarios.map((comentario) => (
                  <article className="comentario" key={comentario.id}>
                    <div>
                      <strong>{comentario.nombre}</strong>
                      <time dateTime={comentario.created_at}>
                        {formatearFechaComentario(comentario.created_at)}
                      </time>
                    </div>
                    <p>{comentario.contenido}</p>

                    <div className="comentario-pie">
                      <button
                        type="button"
                        className={
                          likesComentarios[comentario.id] ? "activo" : ""
                        }
                        disabled={Boolean(
                          likesComentariosProcesando[comentario.id],
                        )}
                        onClick={() => darLikeComentario(comentario.id)}
                        aria-label={
                          likesComentarios[comentario.id]
                            ? "Quitar Me gusta del comentario"
                            : "Me gusta este comentario"
                        }
                      >
                        <span aria-hidden="true">
                          {likesComentarios[comentario.id] ? "♥" : "♡"}
                        </span>
                        {conteosLikesComentarios[comentario.id] ?? 0}
                      </button>
                    </div>

                    {comentario.respuesta_admin && (
                      <div className="respuesta-dreamsan">
                        <div>
                          <strong>DreamSan</strong>
                          {comentario.respondido_at && (
                            <time dateTime={comentario.respondido_at}>
                              {formatearFechaComentario(
                                comentario.respondido_at,
                              )}
                            </time>
                          )}
                        </div>
                        <p>{comentario.respuesta_admin}</p>
                      </div>
                    )}
                  </article>
                ))
              )}
            </div>

            {visitanteNombre ? (
              <form className="comentario-formulario" onSubmit={enviarComentario}>
                <p className="comentando-como">
                  Comentando como <strong>{visitanteNombre}</strong>
                </p>

                <label>
                  <span>Comentario</span>
                  <textarea
                    name="contenido"
                    rows="3"
                    maxLength="500"
                    required
                  />
                </label>

                <label className="campo-trampa" aria-hidden="true">
                  Sitio web
                  <input
                    name="sitio_web"
                    type="text"
                    tabIndex="-1"
                    autoComplete="off"
                  />
                </label>

                {(errorComentarios || avisoComentario) && (
                  <p
                    className={`comentario-mensaje ${
                      errorComentarios ? "error" : "exito"
                    }`}
                    role="status"
                  >
                    {errorComentarios || avisoComentario}
                  </p>
                )}

                <button type="submit" disabled={enviandoComentario}>
                  {enviandoComentario ? "Publicando..." : "Publicar comentario"}
                </button>
              </form>
            ) : (
              <div className="comentario-requiere-login">
                <p>Ingresa con tu nombre para dejar un comentario.</p>
                <button
                  type="button"
                  onClick={() => {
                    setErrorLogin("");
                    setModalLoginAbierto(true);
                  }}
                >
                  Ingresar con mi nombre
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {pasarelaActiva && obraPasarela && (
        <section
          className="pasarela-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Pasarela de obras"
        >
          <div className="pasarela-fondo" aria-hidden="true">
            <img
              key={`fondo-${obraPasarela.id}`}
              src={obraPasarela.imagen}
              alt=""
            />
          </div>

          <div className="pasarela-marca">PASARELA MILA</div>

          <button
            type="button"
            className="pasarela-cerrar"
            onClick={() => setPasarelaActiva(false)}
            aria-label="Cerrar pasarela"
          >
            ×
          </button>

          <div className="pasarela-obra">
            <img
              key={obraPasarela.id}
              src={obraPasarela.imagen}
              alt={obraPasarela.titulo}
            />
          </div>

          {pasarelaInfoVisible && (
            <aside key={`info-${obraPasarela.id}`} className="pasarela-info">
              <div className="pasarela-info-cabecera">
                <span className="pasarela-contador">
                  {String(indicePasarela + 1).padStart(2, "0")} /{" "}
                  {String(obras.length).padStart(2, "0")} ·{" "}
                  {obraPasarela.categoria}
                </span>
                <button
                  type="button"
                  className="pasarela-ocultar-info"
                  onClick={() => setPasarelaInfoVisible(false)}
                  aria-label="Ocultar descripción"
                  title="Ocultar descripción"
                >
                  −
                </button>
              </div>

              <h2>{obraPasarela.titulo}</h2>
              <p className="pasarela-autor">
                Por {obraPasarela.artista} · {obraPasarela.fecha}
              </p>
              {obraPasarela.descripcion && (
                <p className="pasarela-descripcion">
                  {obraPasarela.descripcion}
                </p>
              )}
              <button
                type="button"
                className="pasarela-descargar"
                onClick={() => descargarObra(obraPasarela)}
                disabled={descargando === obraPasarela.id}
              >
                <span aria-hidden="true">↓</span>
                {descargando === obraPasarela.id
                  ? "Preparando descarga..."
                  : "Descargar obra"}
              </button>
            </aside>
          )}

          <div className="pasarela-controles">
            <button
              type="button"
              onClick={() => cambiarPasarela("anterior")}
              aria-label="Obra anterior"
            >
              ‹
            </button>
            <button
              type="button"
              className="pasarela-pausa"
              onClick={() => setPasarelaPausada((pausada) => !pausada)}
              aria-label={
                pasarelaPausada ? "Continuar pasarela" : "Pausar pasarela"
              }
            >
              {pasarelaPausada ? "▶" : "Ⅱ"}
            </button>
            <button
              type="button"
              onClick={() => cambiarPasarela("siguiente")}
              aria-label="Obra siguiente"
            >
              ›
            </button>
            <button
              type="button"
              className={`pasarela-toggle-info ${
                pasarelaInfoVisible ? "activo" : ""
              }`}
              onClick={() => setPasarelaInfoVisible((visible) => !visible)}
              aria-label={
                pasarelaInfoVisible
                  ? "Ocultar descripción"
                  : "Mostrar descripción"
              }
              title={
                pasarelaInfoVisible
                  ? "Ocultar descripción"
                  : "Mostrar descripción"
              }
            >
              i
            </button>
          </div>

          <div className="pasarela-progreso" aria-hidden="true">
            <span
              key={`progreso-${obraPasarela.id}-${pasarelaPausada}`}
              className={pasarelaPausada ? "pausado" : ""}
            />
          </div>
        </section>
      )}

      {modalLoginAbierto && (
        <div
          className="modal-login-fondo"
          role="dialog"
          aria-modal="true"
          aria-label="Ingresar con tu nombre"
          onClick={() => setModalLoginAbierto(false)}
        >
          <form
            className="modal-login-caja"
            onSubmit={ingresarConNombre}
            onClick={(evento) => evento.stopPropagation()}
          >
            <span className="etiqueta">TU PERFIL</span>
            <h2>Ingresa tu nombre</h2>
            <p>
              Sin contraseñas. Usa siempre el mismo nombre para conservar tus
              Me gusta y comentarios.
            </p>

            <input
              type="text"
              value={nombreLogin}
              onChange={(evento) => setNombreLogin(evento.target.value)}
              placeholder="Ej. Camila"
              minLength="2"
              maxLength="40"
              autoFocus
              required
            />

            {errorLogin && <p className="modal-login-error">{errorLogin}</p>}

            <div className="modal-login-acciones">
              <button
                type="button"
                className="modal-login-cancelar"
                onClick={() => setModalLoginAbierto(false)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="modal-login-entrar"
                disabled={cargandoLogin}
              >
                {cargandoLogin ? "Entrando..." : "Continuar"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}

export default App;