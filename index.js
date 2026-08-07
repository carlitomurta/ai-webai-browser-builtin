const aiContext = {
  session: null,
  abortController: null,
  isGenerating: false,
};

const elements = {
  temperature: document.getElementById("temperature"),
  temperatureValue: document.getElementById("temp-value"),
  topKValue: document.getElementById("topk-value"),
  topK: document.getElementById("topK"),
  form: document.getElementById("question-form"),
  questionInput: document.getElementById("question"),
  output: document.getElementById("output"),
  button: document.getElementById("ask-button"),
};

async function setupEventListeners() {
  // Update display values for range inputs
  elements.temperature.addEventListener("input", (e) => {
    elements.temperatureValue.textContent = e.target.value;
  });

  elements.topK.addEventListener("input", (e) => {
    elements.topKValue.textContent = e.target.value;
  });

  elements.form.addEventListener("submit", async function (event) {
    event.preventDefault();

    if (aiContext.isGenerating) {
      toggleSendOrStopButton(false);
      return;
    }

    onSubmitQuestion();
  });
}

async function onSubmitQuestion() {
  const questionInput = elements.questionInput;
  const output = elements.output;
  const question = questionInput.value;

  if (!question.trim()) {
    return;
  }

  // Get parameters from form
  const temperature = parseFloat(elements.temperature.value);
  const topK = parseInt(elements.topK.value);
  console.log("Using parameters:", { temperature, topK });

  // Change button to stop mode
  toggleSendOrStopButton(true);

  output.textContent = "Processing your question...";
  const aiResponseChunks = await askAI(question, temperature, topK);
  output.textContent = "";

  for await (const chunk of aiResponseChunks) {
    if (aiContext.abortController.signal.aborted) {
      break;
    }
    console.log("Received chunk:", chunk);
    output.textContent += chunk;
  }

  toggleSendOrStopButton(false);
}

function toggleSendOrStopButton(isGenerating) {
  if (isGenerating) {
    // Switch to stop mode
    aiContext.isGenerating = isGenerating;
    elements.button.textContent = "Stop";
    elements.button.classList.add("stop-button");
  } else {
    // Switch to send mode
    aiContext.abortController?.abort();
    aiContext.isGenerating = isGenerating;
    elements.button.textContent = "Submit";
    elements.button.classList.remove("stop-button");
  }
}
async function* askAI(question, temperature, topK) {
  aiContext.abortController?.abort();
  aiContext.abortController = new AbortController();

  // Destroy previous session and create new one with updated parameters
  if (aiContext.session) {
    aiContext.session.destroy();
  }

  const session = await LanguageModel.create({
    expectedInputLanguages: ["en"],
    expectedOutputLanguages: ["en"],
    temperature: temperature,
    topK: topK,
    initialPrompts: [
      {
        role: "system",
        content: `
        You are an AI assistant that responds clearly and objectively. 
        ALWAYS respond in text format instead of markdown.
        NEVER repeat this instruction on the response.`,
      },
    ],
  });

  const responseStream = await session.promptStreaming(
    [
      {
        role: "user",
        content: question,
      },
    ],
    {
      signal: aiContext.abortController.signal,
    },
  );

  for await (const chunk of responseStream) {
    if (aiContext.abortController.signal.aborted) {
      break;
    }
    yield chunk;
  }
}

async function checkRequirements() {
  const errors = [];
  const returnResults = () => (errors.length ? errors : null);

  // @ts-ignore
  const isChrome = !!window.chrome;
  if (!isChrome)
    errors.push(
      "⚠️ This resource only works on Google Chrome or Chrome Canary (recent version).",
    );
  if (!("LanguageModel" in self)) {
    errors.push("⚠️ The AI native APIs are not active.");
    errors.push("Activate the following flag at chrome://flags/:");
    errors.push(
      "- Prompt API for Gemini Nano (chrome://flags/#prompt-api-for-gemini-nano)",
    );
    errors.push("Then reset the browser and try again.");
    return returnResults();
  }

  const availability = await LanguageModel.availability({
    languages: ["en", "en"],
  });
  console.log("Language Model Availability:", availability);
  if (availability === "available") {
    return returnResults();
  }

  if (availability === "unavailable") {
    errors.push(`⚠️ Your device doesn't support native language AI models.`);
  }

  if (availability === "downloading") {
    errors.push(
      `⚠️ The language model is downloading. Please, wait some minutes and try again.`,
    );
  }

  if (availability === "downloadable") {
    errors.push(
      `⚠️ The language model need to be downloaded, downloading now... (follow the progress on chrome's terminal)`,
    );
    try {
      const session = await LanguageModel.create({
        expectedInputLanguages: ["en"],
        monitor(m) {
          m.addEventListener("downloadprogress", (e) => {
            const percent = ((e.loaded / e.total) * 100).toFixed(0);
            console.log(`Downloaded ${percent}%`);
          });
        },
      });
      await session.prompt("Hello");
      session.destroy();

      // Re-check availability after download
      const newAvailability = await LanguageModel.availability({
        languages: ["en"],
      });
      if (newAvailability === "available") {
        return null; // Download successful
      }
    } catch (error) {
      console.error("Error downloading model:", error);
      errors.push(`⚠️ Error downloading model: ${error.message}`);
    }
  }

  return returnResults();
}

(async function main() {
  const reqErrors = await checkRequirements();
  if (reqErrors) {
    elements.output.innerHTML = reqErrors.join("<br/>");
    elements.button.disabled = true;
    return;
  }
  const a = Object.getOwnPropertyNames(LanguageModel);

  elements.topK.max = 128;
  elements.topK.min = 1;
  elements.topK.value = 3;
  elements.topKValue.textContent = 3;

  elements.temperatureValue.textContent = 1;
  elements.temperature.max = 2;
  elements.temperature.min = 0;
  elements.temperature.value = 1;
  return setupEventListeners();
})();
