"""Download the int8 ONNX FinBERT (Xenova/finbert) into the Hugging Face cache.

Run at Docker build time so the model is baked into the image and never committed to Git.
"""
from huggingface_hub import hf_hub_download

REPO = "Xenova/finbert"
FILES = ["onnx/model_int8.onnx", "tokenizer.json", "config.json"]

if __name__ == "__main__":
    for f in FILES:
        print(hf_hub_download(REPO, f))
