
python -m import_api    
    
kalo udah kepake portnya
Port 8100 is already in use. Another WorkLens import service may be running. Stop it first (Ctrl+C in its terminal), or choose another port with --port.
PS C:\Users\rahma\OneDrive\Documents\work_lens> ^C
PS C:\Users\rahma\OneDrive\Documents\work_lens> Stop-Process -Id (Get-NetTCPConnection -LocalPort 8100 -State Listen).OwningProcess -Force; python -m import_api
WorkLens import API on http://127.0.0.1:8100  (database: ok)