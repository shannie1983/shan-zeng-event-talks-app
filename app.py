import os
import xml.etree.ElementTree as ET
import requests
from flask import Flask, render_template, jsonify

app = Flask(__name__)

# Route to serve the main HTML page
@app.route('/')
def index():
    return render_template('index.html')

# API endpoint to fetch and parse the BigQuery release notes
@app.route('/api/release-notes')
def get_release_notes():
    url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    try:
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        }
        response = requests.get(url, headers=headers, timeout=15)
        response.raise_for_status()
        
        # Parse the Atom XML
        root = ET.fromstring(response.content)
        # Namespace map for Atom
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        
        entries = []
        for entry in root.findall('atom:entry', ns):
            title_elem = entry.find('atom:title', ns)
            id_elem = entry.find('atom:id', ns)
            updated_elem = entry.find('atom:updated', ns)
            
            # Find the link element (alternate preferred)
            link_elem = entry.find('atom:link[@rel="alternate"]', ns)
            if link_elem is None:
                link_elem = entry.find('atom:link', ns)
                
            content_elem = entry.find('atom:content', ns)
            
            title = title_elem.text if title_elem is not None else ""
            entry_id = id_elem.text if id_elem is not None else ""
            updated = updated_elem.text if updated_elem is not None else ""
            link = link_elem.attrib.get('href') if link_elem is not None else ""
            content = content_elem.text if content_elem is not None else ""
            
            entries.append({
                'id': entry_id,
                'title': title,
                'updated': updated,
                'link': link,
                'content': content
            })
            
        return jsonify({
            'status': 'success',
            'feed_title': root.find('atom:title', ns).text if root.find('atom:title', ns) is not None else 'BigQuery Release Notes',
            'updated': root.find('atom:updated', ns).text if root.find('atom:updated', ns) is not None else '',
            'entries': entries
        })
        
    except requests.exceptions.RequestException as e:
        return jsonify({
            'status': 'error',
            'message': f"Failed to fetch feed: {str(e)}"
        }), 502
    except ET.ParseError as e:
        return jsonify({
            'status': 'error',
            'message': f"Failed to parse feed XML: {str(e)}"
        }), 500
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': f"An unexpected error occurred: {str(e)}"
        }), 500

if __name__ == '__main__':
    app.run(debug=True, host='127.0.0.1', port=5000)
