import os
import json
import re
import threading
import requests
from bs4 import BeautifulSoup
from flask import Flask, request, jsonify, render_template

# Initialize Flask app
# We use relative paths for template and static files to ensure it runs correctly locally.
app = Flask(__name__, static_folder='static', template_folder='templates')
CACHE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'almanax_cache.json')
cache_lock = threading.Lock()

def load_cache():
    """Loads cache safely with a lock."""
    with cache_lock:
        if not os.path.exists(CACHE_FILE):
            return {}
        try:
            with open(CACHE_FILE, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception as e:
            print(f"Error loading cache: {e}")
            return {}

def save_cache(cache_data):
    """Saves cache safely with a lock."""
    with cache_lock:
        try:
            with open(CACHE_FILE, 'w', encoding='utf-8') as f:
                json.dump(cache_data, f, ensure_ascii=False, indent=2)
        except Exception as e:
            print(f"Error saving cache: {e}")

def get_local_image(url):
    """Downloads an external image and returns the local URL path. If it fails, returns the original URL."""
    if not url:
        return ""
    if url.startswith('/static/'):
        return url
        
    cache_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'static', 'cache')
    if not os.path.exists(cache_dir):
        try:
            os.makedirs(cache_dir)
        except Exception as e:
            print(f"Error creating cache directory: {e}")
            return url
            
    # Generate unique clean filename
    filename = url.split('/')[-1]
    if 'dofus-touch' in url:
        filename = f"touch_{filename}"
    elif 'dofus' in url:
        filename = f"dofus_{filename}"
    else:
        filename = re.sub(r'[^a-zA-Z0-9_\.-]', '_', url.replace('https://', '').replace('http://', ''))
        
    local_path = os.path.join(cache_dir, filename)
    local_url = f"/static/cache/{filename}"
    
    if os.path.exists(local_path):
        return local_url
        
    try:
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36'
        }
        r = requests.get(url, headers=headers, timeout=5)
        if r.status_code == 200:
            with open(local_path, 'wb') as f:
                f.write(r.content)
            return local_url
    except Exception as e:
        print(f"Error downloading image {url}: {e}")
        
    return url

def resolve_day_images(day_data):
    """Checks if images are remote and downloads them, replacing with local URLs. Returns True if any changes were made."""
    changed = False
    for game in ['dofus', 'dofustouch']:
        if day_data.get(game):
            img_url = day_data[game].get('resource_img')
            if img_url and not img_url.startswith('/static/'):
                local_url = get_local_image(img_url)
                if local_url != img_url:
                    day_data[game]['resource_img'] = local_url
                    changed = True
    return changed

def download_meryde_logo():
    """Pre-caches the header logo from Krosmoz website."""
    cache_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'static', 'cache')
    if not os.path.exists(cache_dir):
        os.makedirs(cache_dir)
    logo_path = os.path.join(cache_dir, 'meryde_logo.png')
    if not os.path.exists(logo_path):
        try:
            url = "https://staticns.ankama.com/krosmoz/img/uploads/month/14/all_128_128.png"
            headers = {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36'
            }
            r = requests.get(url, headers=headers, timeout=5)
            if r.status_code == 200:
                with open(logo_path, 'wb') as f:
                    f.write(r.content)
        except Exception as e:
            print(f"Error pre-caching logo: {e}")

def scrape_date(date_str):
    """Scrapes a single date from Krosmoz Almanax website and returns clean structures."""
    url = f"https://www.krosmoz.com/es/almanax/{date_str}"
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36'
    }
    
    try:
        response = requests.get(url, headers=headers, timeout=10)
        if response.status_code != 200:
            print(f"Error fetching page {url}: Status code {response.status_code}")
            return None
    except Exception as e:
        print(f"Connection error scraping {date_str}: {e}")
        return None
        
    soup = BeautifulSoup(response.text, 'html.parser')
    achievements = soup.find_all('div', class_='achievement')
    
    # Check if this is a valid Almanax page (needs at least one achievement)
    if not achievements:
        print(f"No achievements found on page for {date_str}")
        return None
        
    day_data = {
        'date': date_str,
        'dofus': None,
        'dofustouch': None
    }
    
    for ach in achievements:
        h4 = ach.find('h4')
        if not h4:
            continue
        title = h4.text.strip().lower()
        
        # Decide if this section belongs to Dofus (PC) or Dofus Touch
        game_key = None
        if "dofus touch" in title:
            game_key = 'dofustouch'
        elif "dofus" in title:
            game_key = 'dofus'
            
        if not game_key:
            continue
            
        mid_div = ach.find('div', class_='mid')
        if not mid_div:
            continue
            
        # 1. Extract bonus name
        bonus_name = ""
        for child in mid_div.children:
            if child.name == 'div' and 'more' in child.get('class', []):
                break
            if isinstance(child, str):
                bonus_name += child
        bonus_name = bonus_name.replace('Bonus:', '').strip()
        
        # 2. Extract bonus description
        more_div = mid_div.find('div', class_='more')
        bonus_desc = ""
        if more_div:
            for child in more_div.children:
                if child.name == 'div' and 'more-infos' in child.get('class', []):
                    break
                if isinstance(child, str):
                    bonus_desc += child
                elif child.name in ['b', 'strong', 'span']:
                    bonus_desc += child.text
        bonus_desc = bonus_desc.strip()
        
        # 3. Extract resource info
        resource_img = ""
        resource_text = ""
        resource_name = "Sin recurso"
        resource_qty = 0
        
        more_infos = mid_div.find('div', class_='more-infos')
        if more_infos:
            content_div = more_infos.find('div', class_='more-infos-content')
            if content_div:
                img = content_div.find('img')
                if img:
                    resource_img = img.get('src', '')
                p_text = content_div.find('p', class_='fleft')
                if p_text:
                    resource_text = p_text.text.strip()
                    # Pattern matching for: "Recolectar X Y y llevárselo a Z" or "Entregar X Y a Z"
                    match = re.search(r'(?:Recolectar|Entregar|Ofrecer)\s+(\d+)\s+(.*?)\s+y\s+llevárselo\s+a', resource_text, re.IGNORECASE)
                    if match:
                        resource_qty = int(match.group(1))
                        resource_name = match.group(2).strip()
                    else:
                        # Fallback for: "Recolectar X Y" or "Entregar X Y"
                        match = re.search(r'(?:Recolectar|Entregar|Ofrecer)\s+(\d+)\s+(.*?)(?:\s+a\s+|$)', resource_text, re.IGNORECASE)
                        if match:
                            resource_qty = int(match.group(1))
                            resource_name = match.group(2).strip()
                        else:
                            resource_name = resource_text
                            
        # 4. Check if the bonus is related to profession experience (Oficios XP)
        is_oficio_xp = False
        full_text = (bonus_name + " " + bonus_desc).lower()
        if any(xp_kw in full_text for xp_kw in ['experiencia', ' xp ', ' exp ']):
            oficio_keywords = [
                'oficio', 'oficios', 'campesino', 'alquimista', 'leñador', 'minero', 
                'cazador', 'pescador', 'joyero', 'sastre', 'zapatero', 'forjador', 
                'escultor', 'manitas', 'forjamago', 'artesanía', 'recolección', 'fabricación'
            ]
            if any(kw in full_text for kw in oficio_keywords):
                is_oficio_xp = True
                
        day_data[game_key] = {
            'bonus_name': bonus_name,
            'bonus_desc': bonus_desc,
            'resource_img': resource_img,
            'resource_text': resource_text,
            'resource_name': resource_name,
            'resource_qty': resource_qty,
            'is_oficio_xp': is_oficio_xp
        }
        
    return day_data

@app.route('/')
def home():
    """Renders the main page and ensures static assets are downloaded."""
    download_meryde_logo()
    return render_template('index.html')

@app.route('/almanax')
def almanax_calendar():
    """Renders the full Almanax resource calendar page."""
    return render_template('almanax.html')

@app.route('/api/day')
def get_day():
    """API endpoint to get the Almanax data for a specific date (YYYY-MM-DD)."""
    date_str = request.args.get('date')
    
    # Validate date format (YYYY-MM-DD)
    if not date_str or not re.match(r'^\d{4}-\d{2}-\d{2}$', date_str):
        return jsonify({'error': 'Invalid date format. Use YYYY-MM-DD'}), 400
        
    # Check cache first
    cache = load_cache()
    changed = False
    
    if date_str in cache:
        day_data = cache[date_str]
        changed = resolve_day_images(day_data)
    else:
        day_data = scrape_date(date_str)
        if not day_data:
            return jsonify({'error': f'Failed to retrieve data for date {date_str}'}), 404
        resolve_day_images(day_data)
        cache[date_str] = day_data
        changed = True
        
    if changed:
        save_cache(cache)
        
    return jsonify(day_data)


@app.route('/almanax_cache.json')
def serve_cache():
    """Serve the full local almanax cache as JSON for client-side tools."""
    cache = load_cache()
    return jsonify(cache)

if __name__ == '__main__':
    # Running locally on port 5000
    app.run(host='127.0.0.1', port=5000, debug=True)
