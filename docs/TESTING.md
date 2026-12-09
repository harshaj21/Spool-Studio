# Spool Studio - Testing Guide

## Objective

Verify the reliability of multilingual speech recognition,
transcript management and relational database operations.

## Speech Recognition Testing

- Record English speech using Auto-detect.
- Record Hindi speech using Auto-detect.
- Record Kannada speech using Auto-detect.
- Test mixed-language conversations.
- Upload an audio file and verify transcription.
- Check for recognition errors and missing words.

## Database CRUD Testing

| Operation | Expected Result |
|---|---|
| Create | New transcript is stored |
| Read | Saved transcript appears in the library |
| Update | Existing record is modified |
| Delete | Selected record is removed |

Use SQLite Viewer to inspect the transcripts table
in data/studio.sqlite during local development.

## Interface Testing

- Verify light and dark modes.
- Collapse and expand the sidebar.
- Test transcript search.
- Verify TXT and PDF exports.
- Check responsive layouts.
- Verify automatic recorder animation.

## Security Testing

- Confirm API keys are excluded from Git.
- Confirm private database records are excluded.
- Verify browser-session data isolation.
- Check speech recognition usage limits.

## Cloud Deployment Testing

- Open the public URL from another device.
- Verify microphone permissions over HTTPS.
- Test speech recognition without local setup.
- Save, edit and delete a cloud transcript.
- Confirm database persistence after refreshing.

## Known Limitations

Recognition accuracy depends on audio quality, accents,
language combinations and the selected AI model.
Cloud transcription is subject to API availability
and usage limits.
