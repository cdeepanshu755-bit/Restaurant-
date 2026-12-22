HOW TO RUN
1. Install Node.js (version 18 or newer) on a computer in the restaurant.
2. Unzip, open a terminal in this folder, run:  node server.js
3. First run prints the Owner and Kitchen PINs. Write them down.
4. Open the printed Owner address. Go to "QR codes" and print one per table.
5. Open the printed Kitchen address on the kitchen screen.

Phones must be on the same Wi-Fi as the computer. To let them order over mobile data,
host this folder on a Node.js host with HTTPS and permanent disk storage.
(Over plain Wi-Fi, PINs travel unencrypted: keep staff on a separate password-protected network.)
Everything is saved in data.json. Back it up. Deleting it resets the system, PINs included.
The QR pictures are drawn with a library from the internet, so the owner device needs internet on that tab.

ORDER FLOW
Customer scans -> orders -> Owner approves -> Kitchen cooks -> Ready -> Served -> Owner clears table.

ONLINE (RAILWAY)
Deploy this repository, add a volume mounted at /data, set the variable DATA_DIR=/data,
then generate a domain. PINs appear in the deploy logs on first run.
