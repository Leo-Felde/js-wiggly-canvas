// ============================================================================
// CANVAS SETUP
// ============================================================================

window.addEventListener("beforeunload", (e) => {
  if (strokes.length > 5) {
    e.preventDefault();
    e.returnValue = "";
    return "";
  }
});

const PIXEL_SCALE = 4;
const DISPLAY_WIDTH = 560;
const DISPLAY_HEIGHT = 420;

const canvas = document.getElementById("main-canvas");
const wrapper = document.getElementById("main-wrapper");
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false;
ctx.lineCap = "round";
ctx.lineJoin = "round";
ctx.miterLimit = 2;

const offscreenCanvas = document.createElement("canvas");
const offCtx = offscreenCanvas.getContext("2d");
offscreenCanvas.width = canvas.width;
offscreenCanvas.height = canvas.height;
offCtx.imageSmoothingEnabled = false;
offCtx.miterLimit = 2;

// ============================================================================
// STATE VARIABLES
// ============================================================================
let isWiggly = true;
let isDrawing = false;
let strokes = [];
let currentPoints = [];
let animationId = null;

// Drawing modes and properties
let currentMode = "pen"; // "pen", "color", or "eraser"
let currentColor = "#000000";
const toolSizes = [7, 10, 16, 21, 26, 36];
let penSizeIndex = 1;
let brushSizeIndex = 2;
let eraserSizeIndex = 2;
let currentWidth = toolSizes[penSizeIndex];

// Undo system
const HISTORY_LIMIT = 12;
let undoHistory = [];
let redoHistory = [];

// ============================================================================
// WIGGLE ANIMATION
// ============================================================================
const WIGGLENESS = 2;
const WIGGLE_FPS = 12;
const WIGGLE_INTERVAL = 1000 / WIGGLE_FPS;
const NOISE_SIZE = 5000;

let lastWiggleTime = 0;
let wiggleFrame = 0;
let globalPointCounter = 0;
let currentStrokeSeed = Math.floor(Math.random() * NOISE_SIZE);

const noiseTableX = Array.from(
  { length: NOISE_SIZE },
  () => Math.random() - 0.5,
);
const noiseTableY = Array.from(
  { length: NOISE_SIZE },
  () => Math.random() - 0.5,
);

// ============================================================================
// UI ELEMENTS
// ============================================================================
const wiggleButton = document.getElementById("wiggle-btn");
const penButton = document.getElementById("pen-btn");
const brushButton = document.getElementById("brush-btn");
const eraserButton = document.getElementById("eraser-btn");
const penToolChoice = document.getElementById("pen-tool-choice");
const brushToolChoice = document.getElementById("brush-tool-choice");
const eraserToolChoice = document.getElementById("eraser-tool-choice");
const toolSettings = document.getElementById("tool-settings");
const undoButton = document.getElementById("undo-btn");
const redoButton = document.getElementById("redo-btn");
const nukeButton = document.getElementById("nuke-btn");

const primaryBtn = document.getElementById("primary-color");
const secondaryBtn = document.getElementById("secondary-color");
const tertiaryBtn = document.getElementById("tertiary-color");
const foregroundBtn = document.getElementById("foreground-color");
const backgroundBtn = document.getElementById("background-color");
const additionalColorSlots = [4, 5, 6, 7, 8].map((number) => ({
  type: `color${number}`,
  btn: document.getElementById(`color${number}`),
  checkbox: document.getElementById(`palette-color${number}-enabled`),
  colorInput: document.getElementById(`palette-color${number}-input`),
  textInput: document.getElementById(`palette-color${number}-input-text`),
}));

const transparencyMaskCheckbox = document.getElementById(
  "transparency-mask-checkbox",
);
transparencyMaskCheckbox.checked = false;

let isTransparencyMask = false;
let backgroundBrushColor = "#ffffff";

const isMobile =
  navigator?.userAgentData?.mobile ??
  /Mobi|Android|iPhone/i.test(navigator.userAgent) ??
  false;
// ================================================================1============
// PALETTE & STYLING
// ============================================================================

const paletteBtn = document.getElementById("palette-btn");
const paletteModal = document.getElementById("palette-modal");
const paletteModalClose = document.getElementById("palette-modal-close");
const paletteList = document.getElementById("palette-list");
const savePaletteBtn = document.getElementById("save-palette-btn");
const resetPaletteBtn = document.getElementById("load-palette-btn");
const paletteStatus = document.getElementById("palette-status");
const PALETTE_STORAGE_KEY = "js-wiggly-canvas.saved-palette";

let currentEditingPalette = null;
let savedPalettes;

paletteBtn.addEventListener("click", () => {
  paletteModal.style.display = "flex";
  populatePaletteList();
});

paletteModalClose.addEventListener("click", () => {
  paletteModal.style.display = "none";
});

paletteModal.addEventListener("click", (e) => {
  if (e.target === paletteModal) {
    paletteModal.style.display = "none";
  }
});

// DEFAULT PALETTE INITIALIZATION
const defaultPalette = DEFAULT_PALETTE.find((p) => p.name === "default");
if (!defaultPalette) throw new Error("The default palette is missing.");

function normalizeStoredPalette(value) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    typeof value.name !== "string" ||
    !value.name.trim()
  ) {
    return null;
  }

  const requiredColors = [
    "background",
    "foreground",
    "primary",
    "secondary",
    "tertiary",
  ];
  const optionalColors = ["color4", "color5", "color6", "color7", "color8"];
  const palette = { name: value.name.trim() };

  for (const type of [...requiredColors, ...optionalColors]) {
    const color = value[type];
    if (requiredColors.includes(type) || color !== undefined) {
      if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color.trim())) {
        return null;
      }
      palette[type] = color.trim();
    }
  }

  return palette;
}

function removeSavedPalettesFromStorage() {
  try {
    localStorage.removeItem(PALETTE_STORAGE_KEY);
    return true;
  } catch (error) {
    console.error("Could not remove the saved palettes.", error);
    return false;
  }
}

function savePalettesToStorage(palettes) {
  try {
    localStorage.setItem(PALETTE_STORAGE_KEY, JSON.stringify(palettes));
    return true;
  } catch (error) {
    console.error("Could not save the palettes.", error);
    return false;
  }
}

function loadSavedPalettes() {
  let serializedPalette;
  try {
    serializedPalette = localStorage.getItem(PALETTE_STORAGE_KEY);
  } catch (error) {
    console.error("Could not read the saved palettes.", error);
    window.alert("Could not access saved palettes in browser storage.");
    return { palettes: {}, activeName: null };
  }

  if (serializedPalette === null) return { palettes: {}, activeName: null };

  let parsedPalettes;
  try {
    parsedPalettes = JSON.parse(serializedPalette);
  } catch (error) {
    console.error("The saved palettes are not valid JSON.", error);
    const removed = removeSavedPalettesFromStorage();
    window.alert(
      removed
        ? "The saved palettes were invalid and have been removed."
        : "The saved palettes were invalid and could not be removed.",
    );
    return { palettes: {}, activeName: null };
  }

  // Migrate the previous single-palette format.
  const legacyPalette = normalizeStoredPalette(parsedPalettes);
  if (
    legacyPalette &&
    DEFAULT_PALETTE.some((palette) => palette.name === legacyPalette.name)
  ) {
    return {
      palettes: { [legacyPalette.name]: legacyPalette },
      activeName: legacyPalette.name,
    };
  }

  const palettes = {};
  const presetNames = new Set(DEFAULT_PALETTE.map((palette) => palette.name));
  const validState =
    parsedPalettes &&
    typeof parsedPalettes === "object" &&
    !Array.isArray(parsedPalettes) &&
    parsedPalettes.palettes &&
    typeof parsedPalettes.palettes === "object" &&
    !Array.isArray(parsedPalettes.palettes);

  if (validState) {
    for (const [name, value] of Object.entries(parsedPalettes.palettes)) {
      const palette = normalizeStoredPalette(value);
      if (!presetNames.has(name) || !palette || palette.name !== name) {
        const removed = removeSavedPalettesFromStorage();
        window.alert(
          removed
            ? "The saved palettes were invalid and have been removed."
            : "The saved palettes were invalid and could not be removed.",
        );
        return { palettes: {}, activeName: null };
      }
      palettes[name] = palette;
    }

    return {
      palettes,
      activeName: Object.prototype.hasOwnProperty.call(
        palettes,
        parsedPalettes.activeName,
      )
        ? parsedPalettes.activeName
        : null,
    };
  }

  const removed = removeSavedPalettesFromStorage();
  window.alert(
    removed
      ? "The saved palettes were invalid and have been removed."
      : "The saved palettes were invalid and could not be removed.",
  );
  return { palettes: {}, activeName: null };
}

savedPalettes = loadSavedPalettes();
let colors =
  savedPalettes.palettes[savedPalettes.activeName] || defaultPalette;
const styleSheet = new CSSStyleSheet();

let selectedColorTool = "pen";
let toolColorSelections = {
  pen: {
    type: "foreground",
    btn: foregroundBtn,
    color: colors.foreground,
  },
  brush: {
    type: "primary",
    btn: primaryBtn,
    color: colors.primary,
  },
};

let backgroundColor = colors.background ?? "#ffffff";
let strokeColor = colors.foreground ?? "#000000";

const applyPalette = () => {
  // Update CSS variables
  document.documentElement.style.setProperty(
    "--color-foreground",
    colors.foreground,
  );
  document.documentElement.style.setProperty(
    "--color-background",
    colors.background,
  );
  document.documentElement.style.setProperty("--color-primary", colors.primary);
  document.documentElement.style.setProperty(
    "--color-secondary",
    colors.secondary,
  );
  document.documentElement.style.setProperty(
    "--color-tertiary",
    colors.tertiary,
  );

  // Update canvas and buttons
  canvas.style.backgroundColor = colors.background;
  foregroundBtn.style.backgroundColor = colors.foreground;
  primaryBtn.style.backgroundColor = colors.primary;
  secondaryBtn.style.backgroundColor = colors.secondary;
  tertiaryBtn.style.backgroundColor = colors.tertiary;
  backgroundBtn.style.backgroundColor = colors.background;
  additionalColorSlots.forEach(({ type, btn }) => {
    btn.hidden = !colors[type];
    if (colors[type]) {
      btn.style.backgroundColor = colors[type];
      document.documentElement.style.setProperty(
        `--color-${type}`,
        colors[type],
      );
    }
  });

  // Update state
  backgroundColor = colors.background;
  strokeColor = colors.foreground;

  normalizeToolColorSelections();
  const activeColorSelection = toolColorSelections[selectedColorTool];
  setActiveColorButton(activeColorSelection.btn, activeColorSelection.color);

  // Remap colors in existing strokes
  remapStrokeColors();

  // Redraw canvas
  drawAllStrokes();
};
selectPalette(colors);

function populatePaletteList() {
  paletteList.innerHTML = "";

  DEFAULT_PALETTE.forEach((presetPalette) => {
    const palette =
      savedPalettes.palettes[presetPalette.name] || presetPalette;
    const paletteItem = document.createElement("div");
    paletteItem.className = "palette-item";
    const additionalColorsPreview = [
      palette.color4,
      palette.color5,
      palette.color6,
      palette.color7,
      palette.color8,
    ]
      .filter(Boolean)
      .map(
        (color) =>
          `<div class="palette-color" style="background-color: ${color}"></div>`,
      )
      .join("");
    paletteItem.innerHTML = `
      <div class="palette-item-name">${palette.name}</div>
      <div class="palette-item-preview">
        <div class="palette-color" style="background-color: ${palette.background}"></div>
        <div class="palette-color" style="background-color: ${palette.foreground}"></div>
        <div class="palette-color" style="background-color: ${palette.primary}"></div>
        <div class="palette-color" style="background-color: ${palette.secondary}"></div>
        <div class="palette-color" style="background-color: ${palette.tertiary}"></div>
        ${additionalColorsPreview}
      </div>
    `;

    paletteItem.addEventListener("click", () => {
      selectPalette(
        savedPalettes.palettes[presetPalette.name] || presetPalette,
      );
    });

    paletteList.appendChild(paletteItem);
  });
}

function selectPalette(palette) {
  currentEditingPalette = { ...palette };
  paletteStatus.textContent = "";

  additionalColorSlots.forEach(({ type, checkbox, colorInput, textInput }) => {
    const color = palette[type];
    checkbox.checked = Boolean(color);
    colorInput.disabled = !color;
    textInput.disabled = !color;
    colorInput.value = color || palette.primary;
    textInput.value = color || "";
  });

  document.getElementById("palette-bg-input").value = palette.background;
  document.getElementById("palette-bg-input-text").value = palette.background;
  document.getElementById("palette-fg-input").value = palette.foreground;
  document.getElementById("palette-fg-input-text").value = palette.foreground;
  document.getElementById("palette-primary-input").value = palette.primary;
  document.getElementById("palette-primary-input-text").value = palette.primary;
  document.getElementById("palette-secondary-input").value = palette.secondary;
  document.getElementById("palette-secondary-input-text").value =
    palette.secondary;
  document.getElementById("palette-tertiary-input").value = palette.tertiary;
  document.getElementById("palette-tertiary-input-text").value =
    palette.tertiary;

  backgroundBrushColor = palette.background;

  colors = currentEditingPalette;
  applyPalette();
}

savePaletteBtn.addEventListener("click", () => {
  if (!currentEditingPalette) return;

  const nextPalettes = {
    ...savedPalettes.palettes,
    [currentEditingPalette.name]: { ...currentEditingPalette },
  };
  const nextSavedPalettes = {
    palettes: nextPalettes,
    activeName: currentEditingPalette.name,
  };

  if (!savePalettesToStorage(nextSavedPalettes)) {
    paletteStatus.textContent =
      "Could not save the palette. Browser storage may be unavailable.";
    return;
  }

  savedPalettes = nextSavedPalettes;
  populatePaletteList();
  paletteStatus.textContent = "Palette saved.";
});

resetPaletteBtn.addEventListener("click", () => {
  const presetPalette =
    DEFAULT_PALETTE.find(
      (palette) => palette.name === currentEditingPalette?.name,
    ) || defaultPalette;
  const nextPalettes = { ...savedPalettes.palettes };
  delete nextPalettes[presetPalette.name];
  const nextSavedPalettes = {
    palettes: nextPalettes,
    activeName:
      savedPalettes.activeName === presetPalette.name
        ? defaultPalette.name
        : savedPalettes.activeName,
  };
  const removed = savePalettesToStorage(nextSavedPalettes);

  if (removed) savedPalettes = nextSavedPalettes;

  selectPalette(presetPalette);
  populatePaletteList();
  paletteStatus.textContent = removed
    ? "Palette reset to its original colors."
    : "Palette reset, but the saved customization could not be removed.";
});

function updateCurrentPalette() {
  if (!currentEditingPalette) return;
  paletteStatus.textContent = "";

  currentEditingPalette.background =
    document.getElementById("palette-bg-input").value;
  currentEditingPalette.foreground =
    document.getElementById("palette-fg-input").value;
  currentEditingPalette.primary = document.getElementById(
    "palette-primary-input",
  ).value;
  currentEditingPalette.secondary = document.getElementById(
    "palette-secondary-input",
  ).value;
  currentEditingPalette.tertiary = document.getElementById(
    "palette-tertiary-input",
  ).value;
  additionalColorSlots.forEach(({ type, checkbox, colorInput }) => {
    if (checkbox.checked) {
      currentEditingPalette[type] = colorInput.value;
    } else {
      delete currentEditingPalette[type];
    }
  });

  colors = currentEditingPalette;
  applyPalette();
}

// ============================================================================
// PALETTE COLOR INPUT LISTENERS
// ============================================================================

// Background color inputs
document.getElementById("palette-bg-input").addEventListener("input", (e) => {
  if (currentEditingPalette) {
    currentEditingPalette.background = e.target.value;
    document.getElementById("palette-bg-input-text").value = e.target.value;
    updateCurrentPalette();
  }
});

document
  .getElementById("palette-bg-input-text")
  .addEventListener("input", (e) => {
    if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) {
      currentEditingPalette.background = e.target.value;
      document.getElementById("palette-bg-input").value = e.target.value;
      updateCurrentPalette();
    }
  });

// Foreground color inputs
document.getElementById("palette-fg-input").addEventListener("input", (e) => {
  if (currentEditingPalette) {
    currentEditingPalette.foreground = e.target.value;
    document.getElementById("palette-fg-input-text").value = e.target.value;
    updateCurrentPalette();
  }
});

document
  .getElementById("palette-fg-input-text")
  .addEventListener("input", (e) => {
    if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) {
      currentEditingPalette.foreground = e.target.value;
      document.getElementById("palette-fg-input").value = e.target.value;
      updateCurrentPalette();
    }
  });

// Primary color inputs
document
  .getElementById("palette-primary-input")
  .addEventListener("input", (e) => {
    if (currentEditingPalette) {
      currentEditingPalette.primary = e.target.value;
      document.getElementById("palette-primary-input-text").value =
        e.target.value;
      updateCurrentPalette();
    }
  });

document
  .getElementById("palette-primary-input-text")
  .addEventListener("input", (e) => {
    if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) {
      currentEditingPalette.primary = e.target.value;
      document.getElementById("palette-primary-input").value = e.target.value;
      updateCurrentPalette();
    }
  });

// Secondary color inputs
document
  .getElementById("palette-secondary-input")
  .addEventListener("input", (e) => {
    if (currentEditingPalette) {
      currentEditingPalette.secondary = e.target.value;
      document.getElementById("palette-secondary-input-text").value =
        e.target.value;
      updateCurrentPalette();
    }
  });

document
  .getElementById("palette-secondary-input-text")
  .addEventListener("input", (e) => {
    if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) {
      currentEditingPalette.secondary = e.target.value;
      document.getElementById("palette-secondary-input").value = e.target.value;
      updateCurrentPalette();
    }
  });

// Tertiary color inputs
document
  .getElementById("palette-tertiary-input")
  .addEventListener("input", (e) => {
    if (currentEditingPalette) {
      currentEditingPalette.tertiary = e.target.value;
      document.getElementById("palette-tertiary-input-text").value =
        e.target.value;
      updateCurrentPalette();
    }
  });

document
  .getElementById("palette-tertiary-input-text")
  .addEventListener("input", (e) => {
    if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) {
      currentEditingPalette.tertiary = e.target.value;
      document.getElementById("palette-tertiary-input").value = e.target.value;
      updateCurrentPalette();
    }
  });

additionalColorSlots.forEach(
  ({ type, btn, checkbox, colorInput, textInput }) => {
    checkbox.addEventListener("change", () => {
      if (!currentEditingPalette) return;

      colorInput.disabled = !checkbox.checked;
      textInput.disabled = !checkbox.checked;
      if (checkbox.checked) {
        colorInput.value =
          currentEditingPalette[type] || currentEditingPalette.primary;
        textInput.value = colorInput.value;
      }
      updateCurrentPalette();
    });

    colorInput.addEventListener("input", (e) => {
      if (!currentEditingPalette) return;
      textInput.value = e.target.value;
      updateCurrentPalette();
    });

    textInput.addEventListener("input", (e) => {
      if (!/^#[0-9a-fA-F]{6}$/.test(e.target.value)) return;
      colorInput.value = e.target.value;
      updateCurrentPalette();
    });

    btn.addEventListener("click", () => {
      selectColorForCurrentTool(type, btn);
    });
  },
);

// ============================================================================
// BUTTON HELPERS
// ============================================================================
function clearAllActiveButtons() {
  foregroundBtn.classList.remove("active");
  primaryBtn.classList.remove("active");
  secondaryBtn.classList.remove("active");
  tertiaryBtn.classList.remove("active");
  additionalColorSlots.forEach(({ btn }) => btn.classList.remove("active"));
  backgroundBtn.classList.remove("active");
  penButton.classList.remove("active");
  brushButton.classList.remove("active");
  eraserButton.classList.remove("active");
}

function setActiveColorButton(activeBtn, color) {
  foregroundBtn.classList.remove("active");
  primaryBtn.classList.remove("active");
  secondaryBtn.classList.remove("active");
  tertiaryBtn.classList.remove("active");
  additionalColorSlots.forEach(({ btn }) => btn.classList.remove("active"));
  backgroundBtn.classList.remove("active");
  activeBtn.classList.add("active");
  currentColor = color;
}

function normalizeToolColorSelections() {
  Object.keys(toolColorSelections).forEach((tool) => {
    let selection = toolColorSelections[tool];
    if (
      !colors[selection.type] ||
      (selection.type === "background" && !isTransparencyMask)
    ) {
      selection = {
        type: "primary",
        btn: primaryBtn,
        color: colors.primary,
      };
      toolColorSelections[tool] = selection;
    } else {
      selection.color = colors[selection.type];
    }
  });
}

function selectColorForCurrentTool(type, btn) {
  const selection = { type, btn, color: colors[type] };
  toolColorSelections[selectedColorTool] = selection;
  setActiveColorButton(btn, selection.color);
  updateSizeButtons();
}

function showToolSettings(toolChoice) {
  toolChoice.insertAdjacentElement("afterend", toolSettings);
  toolSettings.hidden = false;
  document.getElementById("colors-wrapper").hidden =
    toolChoice === eraserToolChoice;
  penButton.setAttribute("aria-expanded", toolChoice === penToolChoice);
  brushButton.setAttribute("aria-expanded", toolChoice === brushToolChoice);
  eraserButton.setAttribute("aria-expanded", toolChoice === eraserToolChoice);
}

showToolSettings(penToolChoice);

// ============================================================================
// KEYBOARD SHORTCUTS
// ============================================================================
document.addEventListener("keydown", (e) => {
  if (isMobile) return;

  // don't trigger while typing or with modals open :)
  if (
    e.target.tagName === "INPUT" ||
    e.target.tagName === "TEXTAREA" ||
    paletteModal.style.display === "flex" ||
    exportModal.style.display === "block"
  ) {
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    (e.shiftKey ? redoButton : undoButton).click();
  }

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
    e.preventDefault();
    redoButton.click();
  }

  // 1-3 select primary colors, 5-9 select additional colors, and 4 selects background.
  if (e.key === "1") {
    e.preventDefault();
    primaryBtn.click();
  }
  if (e.key === "2") {
    e.preventDefault();
    secondaryBtn.click();
  }
  if (e.key === "3") {
    e.preventDefault();
    tertiaryBtn.click();
  }
  if (e.key === "5" && additionalColorSlots[0].btn.hidden === false) {
    e.preventDefault();
    additionalColorSlots[0].btn.click();
  }
  if (e.key === "6" && additionalColorSlots[1].btn.hidden === false) {
    e.preventDefault();
    additionalColorSlots[1].btn.click();
  }
  if (e.key === "7" && additionalColorSlots[2].btn.hidden === false) {
    e.preventDefault();
    additionalColorSlots[2].btn.click();
  }
  if (e.key === "8" && additionalColorSlots[3].btn.hidden === false) {
    e.preventDefault();
    additionalColorSlots[3].btn.click();
  }
  if (e.key === "9" && additionalColorSlots[4].btn.hidden === false) {
    e.preventDefault();
    additionalColorSlots[4].btn.click();
  }
  if (e.key === "4" && isTransparencyMask) {
    e.preventDefault();
    backgroundBtn.click();
  }

  // B for Pencil
  if (e.key.toLowerCase() === "b") {
    e.preventDefault();
    penButton.click();
  }

  // C for Brush
  if (e.key.toLowerCase() === "c") {
    e.preventDefault();
    brushButton.click();
  }

  // E for Eraser
  if (e.key.toLowerCase() === "e") {
    e.preventDefault();
    eraserButton.click();
  }

  // W for Wiggle
  if (e.key.toLowerCase() === "w") {
    e.preventDefault();
    wiggleButton.click();
  }

  // [ and ] for size adjustment
  if (e.key === "[") {
    e.preventDefault();
    const widthButtons = document.querySelectorAll(
      ".size-btn:not([style*='display: none'])",
    );
    if (widthButtons.length > 0) {
      const currentIndex = Array.from(widthButtons).findIndex((btn) =>
        btn.classList.contains("active"),
      );
      if (currentIndex > 0) {
        widthButtons[currentIndex - 1].click();
      }
    }
  }

  if (e.key === "]") {
    e.preventDefault();
    const widthButtons = document.querySelectorAll(
      ".size-btn:not([style*='display: none'])",
    );
    if (widthButtons.length > 0) {
      const currentIndex = Array.from(widthButtons).findIndex((btn) =>
        btn.classList.contains("active"),
      );
      if (currentIndex < widthButtons.length - 1) {
        widthButtons[currentIndex + 1].click();
      }
    }
  }
});

// ============================================================================
// EXPORT FUNCTIONALITY
// ============================================================================

const exportModal = document.getElementById("export-modal");
const exportModalClose = document.getElementById("export-modal-close");
const exportStaticCheckbox = document.getElementById("export-static");
const exportTransparentCheckbox = document.getElementById("export-transparent");
const exportFilenameInput = document.getElementById("export-filename-input");
const exportDoBtn = document.getElementById("export-do-btn");
const exportCancelBtn = document.getElementById("export-cancel-btn");
const headerTitleInput = document.getElementById("header-title");

exportModalClose.addEventListener("click", () => {
  exportModal.style.display = "none";
});

exportCancelBtn.addEventListener("click", () => {
  exportModal.style.display = "none";
});

exportModal.addEventListener("click", (e) => {
  if (e.target === exportModal) {
    exportModal.style.display = "none";
  }
});

exportStaticCheckbox.addEventListener("change", () => {
  if (exportStaticCheckbox.checked) {
    exportDoBtn.textContent = "Export as PNG";
  } else {
    exportDoBtn.textContent = "Export as GIF";
  }
});

exportDoBtn.addEventListener("click", async () => {
  const filename = exportFilenameInput.value || "untitled";
  const isTransparent = exportTransparentCheckbox.checked;
  const isStatic = exportStaticCheckbox.checked;

  if (isStatic) {
    if (isWiggly) {
      isWiggly = false;
      setTimeout(() => {
        exportAsPNG(isTransparent, filename);
        isWiggly = true;
      }, 100);
    } else {
      exportAsPNG(isTransparent, filename);
    }
  } else {
    await exportAsGIF(isTransparent, filename);
  }

  exportModal.style.display = "none";
});

function exportAsPNG(transparent = false, filename = "untitled") {
  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = canvas.width;
  exportCanvas.height = canvas.height;
  const exportCtx = exportCanvas.getContext("2d");

  if (!transparent) {
    exportCtx.fillStyle = canvas.style.backgroundColor;
    exportCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
  }

  exportCtx.drawImage(canvas, 0, 0);

  const link = document.createElement("a");
  link.href = exportCanvas.toDataURL("image/png");
  link.download = `${filename}.png`;
  link.click();
}

async function exportAsGIF(transparent = false, filename = "untitled") {
  if (!window.GIF) {
    const script = document.createElement("script");
    script.src = "gif.js";
    script.async = true;
    document.head.appendChild(script);
    await new Promise((resolve) => (script.onload = resolve));
  }

  const originalWigglyState = isWiggly;

  // Force wiggle ON
  isWiggly = true;

  const gif = new GIF({
    workers: 2,
    quality: 5,
    width: canvas.width,
    height: canvas.height,
    workerScript: "gif.worker.js",
    transparent: transparent ? 0x000000 : null,
  });

  const totalFrames = WIGGLE_FPS;
  const delay = 1000 / WIGGLE_FPS;

  for (let i = 0; i < totalFrames; i++) {
    wiggleFrame++;
    drawAllStrokes();

    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = canvas.width;
    tempCanvas.height = canvas.height;
    const tempCtx = tempCanvas.getContext("2d");

    if (!transparent) {
      tempCtx.fillStyle = canvas.style.backgroundColor || "#ffffff";
      tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
    }

    tempCtx.drawImage(canvas, 0, 0);
    gif.addFrame(tempCanvas, { delay: delay, copy: true });
  }

  return new Promise((resolve) => {
    gif.on("finished", function (blob) {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `${filename}.gif`;
      link.click();

      isWiggly = originalWigglyState;
      resolve();
    });

    gif.render();
  });
}
// ============================================================================
// COLOR BUTTON EVENT LISTENERS
// ============================================================================
primaryBtn.addEventListener("click", (e) => {
  selectColorForCurrentTool("primary", primaryBtn);
});

foregroundBtn.addEventListener("click", () => {
  selectColorForCurrentTool("foreground", foregroundBtn);
});

secondaryBtn.addEventListener("click", (e) => {
  selectColorForCurrentTool("secondary", secondaryBtn);
});

tertiaryBtn.addEventListener("click", (e) => {
  selectColorForCurrentTool("tertiary", tertiaryBtn);
});
backgroundBtn.addEventListener("click", (e) => {
  if (!isTransparencyMask) return;
  selectColorForCurrentTool("background", backgroundBtn);
});

// ============================================================================
// TOOL BUTTON EVENT LISTENERS
// ============================================================================
wiggleButton.addEventListener("click", (e) => {
  isWiggly = !isWiggly;
  if (isWiggly) {
    wiggleButton.classList.add("active");
  } else {
    wiggleButton.classList.remove("active");
  }
});

penButton.addEventListener("click", (e) => {
  clearAllActiveButtons();
  penButton.classList.add("active");

  currentMode = "pen";
  selectedColorTool = "pen";
  const colorSelection = toolColorSelections.pen;
  setActiveColorButton(colorSelection.btn, colorSelection.color);
  currentWidth = toolSizes[penSizeIndex];
  showToolSettings(penToolChoice);
  updateSizeButtons();
});

brushButton.addEventListener("click", (e) => {
  clearAllActiveButtons();
  brushButton.classList.add("active");

  currentMode = "color";
  selectedColorTool = "brush";
  const colorSelection = toolColorSelections.brush;
  setActiveColorButton(colorSelection.btn, colorSelection.color);
  currentWidth = toolSizes[brushSizeIndex];
  showToolSettings(brushToolChoice);
  updateSizeButtons();
});

eraserButton.addEventListener("click", (e) => {
  clearAllActiveButtons();
  eraserButton.classList.add("active");

  currentMode = "eraser";
  currentWidth = toolSizes[eraserSizeIndex];
  showToolSettings(eraserToolChoice);
  updateSizeButtons();
});

function updateHistoryButtons() {
  undoButton.disabled = undoHistory.length === 0;
  redoButton.disabled = redoHistory.length === 0;
}

function recordHistoryState() {
  undoHistory.push(strokes.slice());
  if (undoHistory.length > HISTORY_LIMIT) {
    undoHistory.shift();
  }
  redoHistory = [];
  updateHistoryButtons();
}

undoButton.addEventListener("click", () => {
  if (undoHistory.length === 0) return;
  redoHistory.push(strokes.slice());
  if (redoHistory.length > HISTORY_LIMIT) {
    redoHistory.shift();
  }
  strokes = undoHistory.pop();
  updateHistoryButtons();
  drawAllStrokes();
});

redoButton.addEventListener("click", () => {
  if (redoHistory.length === 0) return;
  undoHistory.push(strokes.slice());
  if (undoHistory.length > HISTORY_LIMIT) {
    undoHistory.shift();
  }
  strokes = redoHistory.pop();
  updateHistoryButtons();
  drawAllStrokes();
});

nukeButton.addEventListener("click", (e) => {
  if (strokes.length > 0) {
    recordHistoryState();
    strokes = [];
    drawAllStrokes();
  }
});

updateHistoryButtons();

// Stroke size
document.querySelectorAll(".size-btn").forEach((btn, index) => {
  btn.addEventListener("click", () => {
    if (currentMode === "pen") {
      penSizeIndex = index;
    } else if (currentMode === "color") {
      brushSizeIndex = index;
    } else {
      eraserSizeIndex = index;
    }
    currentWidth = toolSizes[index];
    updateSizeButtons();
  });
});

const updateSizeButtons = () => {
  const widthButtons = document.querySelectorAll(".size-btn");
  const activeSizeIndex =
    currentMode === "pen"
      ? penSizeIndex
      : currentMode === "color"
        ? brushSizeIndex
        : eraserSizeIndex;

  widthButtons.forEach((btn, index) => {
    if (currentMode === "pen" && index > 2) {
      btn.style.display = "none";
    } else {
      btn.style.display = "block";
    }
    btn.classList.toggle("active", index === activeSizeIndex);
    btn.classList.toggle("circle-mode", currentMode !== "pen");
  });
};

updateSizeButtons();

// ============================================================================
// CANVAS DRAWING EVENT LISTENERS
// ============================================================================
let activePointerId = null;

canvas.addEventListener("contextmenu", (e) => {
  e.preventDefault();
});

canvas.addEventListener("pointerdown", (e) => {
  if (!e.isPrimary || e.button !== 0) return;
  e.preventDefault();
  activePointerId = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  handleStart(e);
});

canvas.addEventListener("pointermove", (e) => {
  if (e.pointerId !== activePointerId) return;
  e.preventDefault();
  handleMovement(e);
});

function handleStart(e) {
  const pos = getScaledMousePos(e);
  isDrawing = true;
  currentPoints = [{ x: pos.x, y: pos.y }];
  startAnimation();
}

function finishPointer(e) {
  if (e.pointerId !== activePointerId) return;
  e.preventDefault();
  if (e.type === "pointerup") addPointerPosition(e);
  activePointerId = null;
  stopDrawing();
}

canvas.addEventListener("pointerup", finishPointer);
canvas.addEventListener("pointercancel", finishPointer);
canvas.addEventListener("lostpointercapture", finishPointer);

function handleMovement(e) {
  if (!isDrawing) return;
  if (typeof e.getCoalescedEvents === "function") {
    e.getCoalescedEvents().forEach(addPointerPosition);
  }
  addPointerPosition(e);
}

function addPointerPosition(e) {
  const pos = getScaledMousePos(e);
  const lastPoint = currentPoints[currentPoints.length - 1];
  if (!lastPoint || pos.x !== lastPoint.x || pos.y !== lastPoint.y) {
    currentPoints.push(pos);
  }
}

// ============================================================================
// STROKE MANAGEMENT
// ============================================================================
function stopDrawing() {
  if (currentPoints.length >= 1) {
    recordHistoryState();
    strokes.push({
      points: [...currentPoints],
      mode: currentMode,
      color: currentColor,
      colorType:
        currentMode === "eraser"
          ? "foreground"
          : toolColorSelections[selectedColorTool].type,
      lineWidth: currentWidth,
      layer: currentMode === "color" ? 0 : 1,
      seed: currentStrokeSeed,
    });
  }
  isDrawing = false;
  currentPoints = [];
  currentStrokeSeed = Math.floor(Math.random() * NOISE_SIZE);
}

// ============================================================================
// ANIMATION LOOP
// ============================================================================
function startAnimation() {
  if (animationId) return;

  function animate(timestamp) {
    if (!lastWiggleTime) lastWiggleTime = timestamp;

    if (timestamp - lastWiggleTime >= WIGGLE_INTERVAL) {
      wiggleFrame++;
      lastWiggleTime = timestamp;
    }

    drawAllStrokes();
    animationId = requestAnimationFrame(animate);
  }

  requestAnimationFrame(animate);
}

// ============================================================================
// RENDERING
// ============================================================================

canvas.width = canvas.clientWidth;
canvas.height = canvas.clientHeight;

// due to the actual resolution being smaller than the screen, get position relative to canvas size :)
function getScaledMousePos(e) {
  if (e === undefined) return;
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;

  return {
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top) * scaleY,
  };
}

function drawAllStrokes() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  offCtx.clearRect(0, 0, offscreenCanvas.width, offscreenCanvas.height);

  const allStrokes = [...strokes];
  if (currentPoints.length >= 1) {
    allStrokes.push({
      points: currentPoints,
      mode: currentMode,
      color: currentColor,
      lineWidth: currentWidth,
      layer: currentMode === "color" ? 0 : 1,
      seed: currentStrokeSeed,
    });
  }

  // PASS 1: Draw Colors and Erasers to the main canvas
  allStrokes.forEach((stroke) => {
    if (stroke.layer === 0 || stroke.mode === "eraser") {
      drawStroke(
        ctx,
        stroke.points,
        stroke.mode,
        stroke.color,
        stroke.lineWidth,
        stroke.seed,
      );
    }
  });

  // PASS 2: Draw Pens and Erasers to the offscreen canvas
  allStrokes.forEach((stroke) => {
    if (stroke.layer === 1 || stroke.mode === "eraser") {
      drawStroke(
        offCtx,
        stroke.points,
        stroke.mode,
        stroke.color,
        stroke.lineWidth,
        stroke.seed,
      );
    }
  });

  // MERGE: Put the Pen layer on top of the Color layer
  ctx.drawImage(offscreenCanvas, 0, 0);
}

function remapStrokeColors() {
  strokes.forEach((stroke) => {
    if (stroke.colorType === "foreground") {
      stroke.color = colors.foreground;
    } else if (colors[stroke.colorType]) {
      stroke.color = colors[stroke.colorType];
    }
  });
}

function drawStroke(targetCtx, points, mode, color, lineWidth, strokeSeed = 0) {
  if (points.length === 0) return;

  targetCtx.save();

  if (mode === "eraser") {
    targetCtx.globalCompositeOperation = "destination-out";
  } else {
    targetCtx.globalCompositeOperation = "source-over";
  }

  targetCtx.lineCap = "round";
  targetCtx.lineJoin = "round";
  targetCtx.lineWidth = lineWidth;
  targetCtx.strokeStyle = color;
  targetCtx.fillStyle = color;

  function getWiggle(pointIndex) {
    if (!isWiggly || mode === "eraser") return { x: 0, y: 0 };
    const index = (strokeSeed + pointIndex + wiggleFrame * 137) % NOISE_SIZE;
    return {
      x: Math.round(noiseTableX[index] * WIGGLENESS),
      y: Math.round(noiseTableY[index] * WIGGLENESS),
    };
  }

  if (points.length === 1) {
    const base = points[0];
    const segments = 12;
    const radius = lineWidth / 2;

    targetCtx.beginPath();

    for (let i = 0; i <= segments; i++) {
      const t = (i / segments) * Math.PI * 2;

      let wiggle = getWiggle(i);
      const r = radius + (wiggle.x + wiggle.y) * 0.3; // shape noise

      const x = base.x + Math.cos(t) * r;
      const y = base.y + Math.sin(t) * r;

      if (i === 0) targetCtx.moveTo(x, y);
      else targetCtx.lineTo(x, y);
    }

    targetCtx.closePath();
    targetCtx.fill();
  } else {
    targetCtx.beginPath();
    let startWiggle = getWiggle(0);
    targetCtx.moveTo(points[0].x + startWiggle.x, points[0].y + startWiggle.y);

    for (let i = 1; i < points.length; i++) {
      let wiggle = getWiggle(i);
      targetCtx.lineTo(points[i].x + wiggle.x, points[i].y + wiggle.y);
    }
    targetCtx.stroke();
  }

  targetCtx.restore();
}

// ============================================================================
// MENU BAR EVENT LISTENERS
// ============================================================================

const menuOptionsBtn = document.getElementById("menu-options-btn");
const optionsDropdown = document.getElementById("options-dropdown");
const menuWiggleToggle = document.getElementById("menu-wiggle-toggle");
const menuPalette = document.getElementById("menu-palette");
const menuExport = document.getElementById("menu-export");

menuOptionsBtn.addEventListener("click", () => {
  optionsDropdown.style.display =
    optionsDropdown.style.display === "none" ? "block" : "none";
});

menuWiggleToggle.addEventListener("click", () => {
  wiggleButton.click();
  optionsDropdown.style.display = "none";
});

menuPalette.addEventListener("click", () => {
  paletteBtn.click();
  optionsDropdown.style.display = "none";
});

menuExport.addEventListener("click", () => {
  exportModal.style.display = "block";
  exportFilenameInput.value = headerTitleInput.value || "untitled";
  optionsDropdown.style.display = "none";
});

// Close dropdown when clicking elsewhere
document.addEventListener("click", (e) => {
  if (
    !menuOptionsBtn.contains(e.target) &&
    !optionsDropdown.contains(e.target)
  ) {
    optionsDropdown.style.display = "none";
  }
});

// Update wiggle toggle text based on state
function updateWiggleToggleText() {
  menuWiggleToggle.textContent = isWiggly ? "Stop Wiggling" : "Resume Wiggling";
}

// Update text whenever wiggle is toggled
const originalWiggleClick = wiggleButton.click;
wiggleButton.addEventListener("click", () => {
  updateWiggleToggleText();
});

transparencyMaskCheckbox.addEventListener("change", (e) => {
  isTransparencyMask = e.target.checked;

  if (isTransparencyMask) {
    canvas.classList.add("transparency-mask");
    exportTransparentCheckbox.checked = true;
    backgroundBtn.style.display = "block";
  } else {
    canvas.classList.remove("transparency-mask");
    exportTransparentCheckbox.checked = false;

    backgroundBtn.style.display = "none";
    normalizeToolColorSelections();
    const activeColorSelection = toolColorSelections[selectedColorTool];
    setActiveColorButton(activeColorSelection.btn, activeColorSelection.color);
  }

  drawAllStrokes();
});
