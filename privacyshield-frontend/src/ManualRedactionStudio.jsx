
import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Document, Page, pdfjs } from "react-pdf";
import workerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";

import {
  UploadCloud,
  FileText,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Undo2,
  Trash2,
  ShieldCheck,
  Loader2,
  MousePointer2,
  X,
  Crosshair,
  SquareDashed
} from "lucide-react";

import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import "./ManualRedactionStudio.css";

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

export default function ManualRedactionStudio() {
  const [file, setFile] = useState(null);
  const [fileUrl, setFileUrl] = useState("");
  const [pageCount, setPageCount] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(1);

  const [selections, setSelections] = useState([]);
  const [drawing, setDrawing] = useState(null);
  const [drawMode, setDrawMode] = useState(true);

  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);

  const fileInput = useRef(null);
  const pageRef = useRef(null);
  const startPoint = useRef(null);

  // Create PDF preview URL.
  useEffect(() => {
    if (!file) {
      setFileUrl("");
      return;
    }

    const url = URL.createObjectURL(file);
    setFileUrl(url);

    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Upload PDF.
  const chooseFile = (newFile) => {
    if (!newFile) return;

    if (
      newFile.type !== "application/pdf" &&
      !newFile.name.toLowerCase().endsWith(".pdf")
    ) {
      setError("Please choose a PDF file.");
      return;
    }

    if (newFile.size > 25 * 1024 * 1024) {
      setError("PDF must be smaller than 25 MB.");
      return;
    }

    setFile(newFile);
    setPageNumber(1);
    setPageCount(0);
    setZoom(1);
    setSelections([]);
    setDrawing(null);
    startPoint.current = null;
    setError("");

    if (fileInput.current) {
      fileInput.current.value = "";
    }
  };

  // Convert mouse position into normalized PDF page coordinates.
  const getPageCoordinates = (event) => {
    const page = pageRef.current;

    if (!page) return null;

    const rect = page.getBoundingClientRect();

    if (!rect.width || !rect.height) return null;

    return {
      x: Math.max(
        0,
        Math.min(1, (event.clientX - rect.left) / rect.width)
      ),
      y: Math.max(
        0,
        Math.min(1, (event.clientY - rect.top) / rect.height)
      )
    };
  };

  // Start drawing a redaction rectangle.
  const handlePointerDown = (event) => {
    if (!drawMode || !pageRef.current) return;

    if (event.button !== 0) return;

    event.preventDefault();

    const point = getPageCoordinates(event);

    if (!point) return;

    startPoint.current = point;

    event.currentTarget.setPointerCapture(event.pointerId);

    setDrawing({
      x: point.x,
      y: point.y,
      width: 0,
      height: 0
    });
  };

  // Update rectangle while dragging.
  const handlePointerMove = (event) => {
    if (!startPoint.current) return;

    const point = getPageCoordinates(event);

    if (!point) return;

    const start = startPoint.current;

    const left = Math.min(start.x, point.x);
    const top = Math.min(start.y, point.y);
    const right = Math.max(start.x, point.x);
    const bottom = Math.max(start.y, point.y);

    setDrawing({
      x: left,
      y: top,
      width: right - left,
      height: bottom - top
    });
  };

  // Finish and save rectangle.
  const handlePointerUp = (event) => {
    if (!startPoint.current) return;

    const point = getPageCoordinates(event);

    if (!point) {
      startPoint.current = null;
      setDrawing(null);
      return;
    }

    const start = startPoint.current;

    const left = Math.min(start.x, point.x);
    const top = Math.min(start.y, point.y);
    const right = Math.max(start.x, point.x);
    const bottom = Math.max(start.y, point.y);

    const width = right - left;
    const height = bottom - top;

    // Ignore accidental clicks and extremely small rectangles.
    if (width > 0.003 && height > 0.003) {
      setSelections((previous) => [
        ...previous,
        {
          id: crypto.randomUUID(),
          pageIndex: pageNumber - 1,
          text: `Redaction area ${previous.length + 1}`,
          areas: [
            {
              x: left,
              y: top,
              width,
              height
            }
          ]
        }
      ]);
    }

    startPoint.current = null;
    setDrawing(null);
  };

  // Cancel unfinished rectangle.
  const handlePointerCancel = () => {
    startPoint.current = null;
    setDrawing(null);
  };

  // Undo last rectangle.
  const undoSelection = () => {
    setSelections((previous) => previous.slice(0, -1));
  };

  // Remove all rectangles.
  const clearSelections = () => {
    setSelections([]);
    setDrawing(null);
  };

  // Remove one rectangle.
  const removeSelection = (id) => {
    setSelections((previous) =>
      previous.filter((item) => item.id !== id)
    );
  };

  // Export permanently redacted PDF.
  const exportRedactedPdf = async () => {
    if (!file || !selections.length) {
      setError("Draw at least one redaction rectangle first.");
      return;
    }

    setExporting(true);
    setError("");

    try {
      const rectangles = selections.flatMap((item) =>
        item.areas.map((area) => ({
          pageIndex: item.pageIndex,
          ...area
        }))
      );

      const form = new FormData();

      form.append("file", file);
      form.append("rectangles", JSON.stringify(rectangles));

      const response = await axios.post(
        "/api/documents/manual-redact",
        form,
        {
          responseType: "blob"
        }
      );

      const blob = new Blob([response.data], {
        type: "application/pdf"
      });

      if (!blob.size) {
        throw new Error("The server returned an empty PDF.");
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download =
        `PrivacyShield-Manual-Redacted-${file.name}`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(url), 1000);

    } catch (err) {
      let message =
        err.message || "Could not export the redacted PDF.";

      if (err.response?.data instanceof Blob) {
        try {
          const errorData = JSON.parse(
            await err.response.data.text()
          );

          message = errorData.message || message;
        } catch {
          message = "Could not export the redacted PDF.";
        }
      }

      setError(message);

    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="manual-studio">

      {/* HEADER */}
      <div className="page-heading">
        <div className="page-heading-icon">
          <MousePointer2 size={28} />
        </div>

        <div className="page-heading-copy">
          <h1>Manual Redaction Studio</h1>
          <p>
            Draw rectangles around information you want to hide.
          </p>
        </div>
      </div>

      {/* TOOLBAR */}
      <div className="manual-toolbar panel">

        <div className="manual-toolbar-left">

          <button
            className="choose-file"
            onClick={() => fileInput.current?.click()}
          >
            <UploadCloud size={17} />
            Open PDF
          </button>

          <input
            ref={fileInput}
            type="file"
            accept=".pdf,application/pdf"
            hidden
            onChange={(event) =>
              chooseFile(event.target.files?.[0])
            }
          />

          {file && (
            <span className="manual-filename">
              <FileText size={16} />
              {file.name}
            </span>
          )}

        </div>

        {file && (
          <div className="manual-toolbar-right">

            <button
              className={`manual-tool-button ${
                drawMode ? "active-draw-tool" : ""
              }`}
              onClick={() => {
                setDrawMode((value) => !value);
                setDrawing(null);
                startPoint.current = null;
              }}
              title="Toggle rectangle selection"
            >
              <SquareDashed size={17} />
            </button>

            <span className="manual-mode-label">
              {drawMode ? "Draw mode" : "View mode"}
            </span>

            <button
              className="manual-tool-button"
              disabled={zoom <= 0.6}
              onClick={() =>
                setZoom((value) =>
                  Math.max(0.6, Number((value - 0.1).toFixed(2)))
                )
              }
              title="Zoom out"
            >
              <ZoomOut size={17} />
            </button>

            <span>{Math.round(zoom * 100)}%</span>

            <button
              className="manual-tool-button"
              disabled={zoom >= 1.8}
              onClick={() =>
                setZoom((value) =>
                  Math.min(1.8, Number((value + 0.1).toFixed(2)))
                )
              }
              title="Zoom in"
            >
              <ZoomIn size={17} />
            </button>

            <button
              className="manual-tool-button"
              disabled={!selections.length}
              onClick={undoSelection}
              title="Undo last selection"
            >
              <Undo2 size={17} />
            </button>

            <button
              className="manual-tool-button"
              disabled={!selections.length}
              onClick={clearSelections}
              title="Clear all selections"
            >
              <Trash2 size={17} />
            </button>

          </div>
        )}

      </div>

      {/* ERROR */}
      {error && (
        <div className="alert error">
          <X size={17} />
          <span>{error}</span>

          <button onClick={() => setError("")}>
            <X size={15} />
          </button>
        </div>
      )}

      {!file ? (

        /* EMPTY STATE */
        <div
          className="panel manual-empty"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            chooseFile(event.dataTransfer.files?.[0]);
          }}
        >
          <UploadCloud size={48} />

          <h2>Open a PDF to get started</h2>

          <p>
            Choose a document and draw around the information you want to hide.
          </p>

          <button
            className="choose-file"
            onClick={() => fileInput.current?.click()}
          >
            Select PDF
          </button>

          <small>PDF files · Maximum 25 MB</small>
        </div>

      ) : (

        /* WORKSPACE */
        <div className="manual-workspace">

          {/* PDF PREVIEW */}
          <section className="panel manual-preview-panel">

            <div className="manual-preview-heading">

              <strong>Document Preview</strong>

              <div className="manual-page-controls">

                <button
                  className="manual-tool-button"
                  disabled={pageNumber <= 1}
                  onClick={() => {
                    setPageNumber((p) => p - 1);
                    setDrawing(null);
                  }}
                >
                  <ChevronLeft size={18} />
                </button>

                <span>
                  {pageNumber} / {pageCount || "…"}
                </span>

                <button
                  className="manual-tool-button"
                  disabled={pageNumber >= pageCount}
                  onClick={() => {
                    setPageNumber((p) => p + 1);
                    setDrawing(null);
                  }}
                >
                  <ChevronRight size={18} />
                </button>

              </div>

            </div>

            <div className="manual-preview-scroll">

              <Document
                file={fileUrl}
                onLoadSuccess={({ numPages }) =>
                  setPageCount(numPages)
                }
                onLoadError={(err) =>
                  setError(err.message)
                }
                loading={
                  <div className="loading-panel">
                    <Loader2 className="spin" size={24} />
                    Loading PDF...
                  </div>
                }
              >

                <div
                  ref={pageRef}
                  className={`manual-pdf-page ${
                    drawMode ? "is-drawing" : ""
                  }`}
                  data-page-index={pageNumber - 1}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerCancel}
                  onContextMenu={(event) => event.preventDefault()}
                >

                  <Page
                    pageNumber={pageNumber}
                    width={760}
                    scale={zoom}
                    renderTextLayer={false}
                    renderAnnotationLayer={false}
                  />

                  {/* SAVED RECTANGLES */}
                  <div className="redaction-overlay">

                    {selections
                      .filter(
                        (item) => item.pageIndex === pageNumber - 1
                      )
                      .map((item) =>
                        item.areas.map((area, areaIndex) => (
                          <div
                            key={`${item.id}-${areaIndex}`}
                            className="redaction-selection-box"
                            style={{
                              left: `${area.x * 100}%`,
                              top: `${area.y * 100}%`,
                              width: `${area.width * 100}%`,
                              height: `${area.height * 100}%`
                            }}
                          >
                            <span className="redaction-box-label">
                              {item.id.slice(0, 5)}
                            </span>
                          </div>
                        ))
                      )}

                    {/* CURRENT DRAWING */}
                    {drawing && (
                      <div
                        className="redaction-selection-box drawing-box"
                        style={{
                          left: `${drawing.x * 100}%`,
                          top: `${drawing.y * 100}%`,
                          width: `${drawing.width * 100}%`,
                          height: `${drawing.height * 100}%`
                        }}
                      />
                    )}

                  </div>

                </div>

              </Document>

            </div>

            <p className="manual-instruction">
              <Crosshair size={15} />

              {drawMode
                ? "Click and drag around the information you want to redact."
                : "View mode enabled. Turn on rectangle selection to draw areas."}
            </p>

          </section>

          {/* SELECTION PANEL */}
          <aside className="panel manual-selection-panel">

            <div className="panel-title">
              <ShieldCheck size={21} />

              <h2>Selected Areas</h2>

              <span className="finding-count">
                {selections.length}
              </span>
            </div>

            {selections.length ? (

              <div className="manual-selection-list">

                {selections.map((item, index) => (

                  <div
                    className="manual-selection-item"
                    key={item.id}
                  >

                    <div>
                      <span>
                        Area {index + 1} · Page {item.pageIndex + 1}
                      </span>

                      <strong>
                        Rectangular redaction area
                      </strong>
                    </div>

                    <button
                      className="manual-remove-button"
                      onClick={() => removeSelection(item.id)}
                      title="Remove area"
                    >
                      <X size={16} />
                    </button>

                  </div>

                ))}

              </div>

            ) : (

              <div className="manual-no-selection">
                <SquareDashed size={28} />

                <p>No areas selected yet.</p>

                <small>
                  Drag over the PDF to create a rectangle.
                </small>
              </div>

            )}

            <button
              className="redact-button"
              disabled={!selections.length || exporting}
              onClick={exportRedactedPdf}
            >

              {exporting ? (
                <Loader2 className="spin" size={18} />
              ) : (
                <ShieldCheck size={18} />
              )}

              {exporting
                ? "Redacting PDF..."
                : "Redact Selected"}

            </button>

            <p className="manual-security-note">
              Selected rectangular areas will be permanently redacted
              by the backend. The original PDF is not modified.
            </p>

          </aside>

        </div>

      )}

    </div>
  );
}
