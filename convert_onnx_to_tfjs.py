#!/usr/bin/env python3
"""
Convertisseur ONNX -> TensorFlow.js pour wake word JARVIS
Usage: python convert_onnx_to_tfjs.py --input model.onnx --output ./models/wake-word
"""

import argparse
import os
import sys

def convert_onnx_to_tfjs(input_path, output_dir, quantize=True):
    try:
        import onnx
        import onnxruntime as ort
        import tensorflow as tf
        import tf2onnx
        from tensorflowjs.converters import save_keras_model
    except ImportError as e:
        print(f"Missing dependency: {e}")
        print("Install: pip install onnx onnxruntime tensorflow tf2onnx tensorflowjs")
        return False

    print(f"Loading ONNX model: {input_path}")
    onnx_model = onnx.load(input_path)
    onnx.checker.check_model(onnx_model)

    # Convertir ONNX -> TensorFlow SavedModel
    import tempfile
    with tempfile.TemporaryDirectory() as tmpdir:
        tf_model_path = os.path.join(tmpdir, 'tf_model')
        print("Converting ONNX -> TensorFlow...")
        tf2onnx.convert.from_onnx(onnx_model, output_path=tf_model_path)

        # Charger comme Keras model
        model = tf.saved_model.load(tf_model_path)
        # Pour tf2onnx, on récupère la signature serving_default
        concrete_func = model.signatures['serving_default']

        # Créer modèle Keras wrapper
        @tf.function(input_signature=[tf.TensorSpec(shape=[None, 49, 40, 1], dtype=tf.float32, name='input')])
        def serving_fn(input):
            return concrete_func(input=input)

        keras_model = tf.keras.Model(inputs=[tf.keras.Input(shape=[49, 40, 1], name='input')],
                                     outputs=serving_fn(tf.keras.Input(shape=[49, 40, 1])))

        # Quantization optionnelle (poids int8)
        if quantize:
            print("Applying quantization...")
            converter = tf.lite.TFLiteConverter.from_keras_model(keras_model)
            converter.optimizations = [tf.lite.Optimize.DEFAULT]
            converter.target_spec.supported_ops = [
                tf.lite.OpsSet.TFLITE_BUILTINS_INT8,
                tf.lite.OpsSet.TFLITE_BUILTINS
            ]
            converter.inference_input_type = tf.uint8
            converter.inference_output_type = tf.uint8
            # Representative dataset pour calibration
            def rep_dataset():
                for _ in range(100):
                    yield [tf.random.normal([1, 49, 40, 1], dtype=tf.float32).numpy()]
            converter.representative_dataset = rep_dataset
            tflite_model = converter.convert()

            # Sauvegarder TFLite pour référence
            tflite_path = os.path.join(output_dir, 'model.tflite')
            os.makedirs(output_dir, exist_ok=True)
            with open(tflite_path, 'wb') as f:
                f.write(tflite_model)
            print(f"TFLite saved: {tflite_path}")

        # Convertir vers TF.js
        print("Converting to TF.js format...")
        os.makedirs(output_dir, exist_ok=True)
        save_keras_model(keras_model, output_dir)

        # Générer metadata
        import json
        metadata = {
            "format": "tfjs_layers_model",
            "modelTopologyType": "JSON",
            "weightsManifest": [],
            "inputShape": [1, 49, 40, 1],
            "outputShape": [1, 1],
            "sampleRate": 16000,
            "frameSize": 512,
            "frameShift": 160,
            "numMfcc": 40,
            "numFrames": 49,
            "threshold": 0.85,
            "labels": ["jarvis"],
            "version": "1.0"
        }
        with open(os.path.join(output_dir, 'metadata.json'), 'w') as f:
            json.dump(metadata, f, indent=2)

        print(f"TF.js model saved to: {output_dir}")
        return True


def main():
    parser = argparse.ArgumentParser(description='Convert ONNX wake word model to TF.js')
    parser.add_argument('--input', required=True, help='Input ONNX model path')
    parser.add_argument('--output', required=True, help='Output directory for TF.js model')
    parser.add_argument('--no-quantize', action='store_true', help='Disable INT8 quantization')
    args = parser.parse_args()

    success = convert_onnx_to_tfjs(args.input, args.output, quantize=not args.no_quantize)
    sys.exit(0 if success else 1)


if __name__ == '__main__':
    main()