use minisign_verify::{PublicKey, Signature};
use std::{env, fs, path::Path};

fn main() {
    let args: Vec<_> = env::args_os().collect();
    assert_eq!(args.len(), 4);
    let key = PublicKey::from_file(Path::new(&args[1])).expect("Invalid update key");
    let signature = Signature::from_file(Path::new(&args[3])).expect("Invalid update signature");
    key.verify(&fs::read(&args[2]).expect("Missing archive"), &signature, false)
        .expect("Update verification failed");
}
