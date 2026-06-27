import os
import datetime
import time
import sys

# Ensure we can import from the current directory
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

try:
    from app import load_cache, save_cache, scrape_date, resolve_day_images
except ImportError as e:
    print(f"Error importing app.py components: {e}")
    sys.exit(1)

def main():
    print("====================================================")
    print("   Calentador de Caché de Almanax 2026 (Resto del Año)")
    print("====================================================")
    
    # Range: from today (2026-06-20) to December 31, 2026
    start_date = datetime.date(2028, 1, 1)
    end_date = datetime.date(2028, 12, 31)
    
    dates = []
    curr = start_date
    while curr <= end_date:
        dates.append(curr.strftime('%Y-%m-%d'))
        curr += datetime.timedelta(days=1)
        
    total_days = len(dates)
    print(f"Periodo: {start_date} al {end_date} ({total_days} días)")
    
    cache = load_cache()
    print(f"Caché actual contiene: {len(cache)} días registrados.")
    
    # Determine dates that need parsing or downloading local images
    dates_to_process = []
    for d in dates:
        if d not in cache:
            dates_to_process.append((d, True))  # Needs full scraping
        else:
            # Check if this cached item has remote images that need downloading
            day_data = cache[d]
            has_remote_img = False
            for game in ['dofus', 'dofustouch']:
                if day_data.get(game):
                    img = day_data[game].get('resource_img')
                    if img and not img.startswith('/static/'):
                        has_remote_img = True
                        break
            if has_remote_img:
                dates_to_process.append((d, False))  # Only needs image download
                
    to_process_count = len(dates_to_process)
    print(f"Días que requieren scraping o descarga de imágenes: {to_process_count}")
    
    if to_process_count == 0:
        print("¡Todo al día! Todas las fechas e imágenes ya están guardadas de forma local.")
        return
        
    print("\nIniciando descarga incremental (puedes detener este proceso con Ctrl+C)...")
    
    count = 0
    for date_str, needs_scrape in dates_to_process:
        count += 1
        print(f"[{count}/{to_process_count}] Procesando {date_str}... ", end="", flush=True)
        
        try:
            if needs_scrape:
                # Scrape from official web
                day_data = scrape_date(date_str)
                if day_data:
                    # Download images locally
                    resolve_day_images(day_data)
                    # Update local cache safely
                    cache[date_str] = day_data
                    save_cache(cache)
                    print("[OK] Guardado en caché (Scraped)")
                    # Polite sleep delay
                    time.sleep(0.3)
                else:
                    print("[ERROR] Error al scrapear página")
            else:
                # Exists in cache, just need local images
                day_data = cache[date_str]
                if resolve_day_images(day_data):
                    save_cache(cache)
                    print("[UPDATED] Imágenes descargadas localmente y caché actualizada")
                else:
                    print("[OK] Imágenes ya estaban locales")
        except KeyboardInterrupt:
            print("\n\nProceso interrumpido por el usuario. Avance guardado.")
            break
        except Exception as e:
            print(f"[EXCEPTION] Error inesperado: {e}")
            
    print("\n====================================================")
    print("   Proceso finalizado. Caché calentada.")
    print("====================================================")

if __name__ == '__main__':
    main()
